import JSZip from 'jszip'
import { sanitizeToHtml } from './sanitize'
import type { ParsedBook } from './index'

const XLINK = 'http://www.w3.org/1999/xlink'

function resolvePath(base: string, rel: string) {
  rel = decodeURIComponent(rel.split('#')[0])
  if (rel.startsWith('/')) return rel.slice(1)
  const parts = base.split('/').slice(0, -1)
  for (const seg of rel.split('/')) {
    if (seg === '..') parts.pop()
    else if (seg !== '.' && seg !== '') parts.push(seg)
  }
  return parts.join('/')
}

function parseXml(s: string, type: DOMParserSupportedType = 'application/xml') {
  const doc = new DOMParser().parseFromString(s, type)
  if (doc.querySelector('parsererror') && type !== 'text/html') return new DOMParser().parseFromString(s, 'text/html')
  return doc
}

function text(el: Element | null | undefined) {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim()
}

function byLocal(root: Document | Element, name: string) {
  return Array.from(root.getElementsByTagName('*')).filter((e) => e.localName === name)
}

export async function parseEpub(buf: ArrayBuffer, onProgress?: (p: number) => void): Promise<ParsedBook> {
  const zip = await JSZip.loadAsync(buf)
  const file = (p: string) => zip.file(p) || zip.file(decodeURIComponent(p)) || Object.values(zip.files).find((f) => f.name.toLowerCase() === p.toLowerCase()) || null

  const container = await file('META-INF/container.xml')?.async('string')
  if (!container) throw new Error('EPUB tidak valid (container.xml hilang)')
  const opfPath = byLocal(parseXml(container), 'rootfile')[0]?.getAttribute('full-path')
  if (!opfPath) throw new Error('EPUB tidak valid (OPF hilang)')
  const opf = parseXml((await file(opfPath)?.async('string')) || '')

  const title = text(byLocal(opf, 'title')[0]) || 'Tanpa judul'
  const author = byLocal(opf, 'creator').map(text).filter(Boolean).join(', ') || 'Penulis tidak diketahui'
  const language = text(byLocal(opf, 'language')[0]) || undefined

  const manifest = new Map<string, { href: string; type: string; props: string }>()
  for (const it of byLocal(opf, 'item')) {
    manifest.set(it.getAttribute('id') || '', {
      href: resolvePath(opfPath, it.getAttribute('href') || ''),
      type: it.getAttribute('media-type') || '',
      props: it.getAttribute('properties') || '',
    })
  }
  const spineEl = byLocal(opf, 'spine')[0]
  const spine = byLocal(opf, 'itemref')
    .filter((r) => r.getAttribute('linear') !== 'no')
    .map((r) => manifest.get(r.getAttribute('idref') || ''))
    .filter((m): m is { href: string; type: string; props: string } => !!m && /html|xml/.test(m.type))

  /* ---------- cover ---------- */
  let coverPath: string | undefined
  for (const m of manifest.values()) if (m.props.includes('cover-image')) coverPath = m.href
  if (!coverPath) {
    const metaCover = byLocal(opf, 'meta').find((m) => m.getAttribute('name') === 'cover')?.getAttribute('content')
    if (metaCover) coverPath = manifest.get(metaCover)?.href
  }
  if (!coverPath) {
    for (const [id, m] of manifest) if (/cover/i.test(id + m.href) && m.type.startsWith('image/')) coverPath = m.href
  }

  /* ---------- table of contents ---------- */
  const tocTitles = new Map<string, string>()
  const navItem = [...manifest.values()].find((m) => m.props.includes('nav'))
  try {
    if (navItem) {
      const nav = parseXml((await file(navItem.href)?.async('string')) || '', 'application/xhtml+xml')
      const tocNav = byLocal(nav, 'nav').find((n) => (n.getAttribute('epub:type') || n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || '').includes('toc')) || byLocal(nav, 'nav')[0]
      tocNav?.querySelectorAll('a').forEach((a) => {
        const p = resolvePath(navItem.href, a.getAttribute('href') || '')
        if (!tocTitles.has(p) && text(a)) tocTitles.set(p, text(a))
      })
    }
    const ncxId = spineEl?.getAttribute('toc')
    const ncx = ncxId ? manifest.get(ncxId) : [...manifest.values()].find((m) => m.type.includes('dtbncx'))
    if (ncx && !tocTitles.size) {
      const doc = parseXml((await file(ncx.href)?.async('string')) || '')
      for (const np of byLocal(doc, 'navPoint')) {
        const label = text(byLocal(np, 'text')[0])
        const src = byLocal(np, 'content')[0]?.getAttribute('src')
        if (src && label) {
          const p = resolvePath(ncx.href, src)
          if (!tocTitles.has(p)) tocTitles.set(p, label)
        }
      }
    }
  } catch {
    /* toc is optional */
  }

  /* ---------- chapters ---------- */
  const assets: Record<string, Blob> = {}
  const pendingAssets = new Set<string>()
  const spineIndex = new Map(spine.map((s, i) => [s.href, i]))
  const chapters: { title: string; html: string }[] = []

  for (let i = 0; i < spine.length; i++) {
    const item = spine[i]
    const raw = await file(item.href)?.async('string')
    onProgress?.((i + 1) / spine.length)
    if (!raw) continue
    let doc = parseXml(raw, 'application/xhtml+xml')
    if (!doc.body && !byLocal(doc, 'body').length) doc = parseXml(raw, 'text/html')
    const body = (doc.body || byLocal(doc, 'body')[0]) as Element | undefined
    if (!body) continue
    const html = sanitizeToHtml(body, {
      image: (src) => {
        if (!src || /^https?:/.test(src)) return undefined
        const p = resolvePath(item.href, src)
        pendingAssets.add(p)
        return p
      },
      link: (href) => {
        const [path, frag] = href.split('#')
        const target = path ? resolvePath(item.href, path) : item.href
        const idx = spineIndex.get(target)
        if (idx === undefined) return undefined
        return `${idx}${frag ? '#' + frag : ''}`
      },
    })
    const plain = html.replace(/<[^>]+>/g, '').trim()
    if (!plain && !html.includes('data-asset')) continue
    const tmp = document.createElement('div')
    tmp.innerHTML = html
    const heading = tmp.querySelector('h1,h2,h3')
    const title = tocTitles.get(item.href) || text(heading) || (plain ? plain.slice(0, 40) + '…' : `Bagian ${i + 1}`)
    chapters.push({ title: title.slice(0, 120), html })
  }

  for (const p of pendingAssets) {
    const f = file(p)
    if (f) assets[p] = new Blob([await f.async('arraybuffer')], { type: guessMime(p) })
  }

  let cover: Blob | undefined
  if (coverPath) {
    const f = file(coverPath)
    if (f) cover = new Blob([await f.async('arraybuffer')], { type: guessMime(coverPath) })
  }
  // cover-only first chapter: drop it (we show the cover elsewhere)
  if (chapters.length > 1 && !chapters[0].html.replace(/<img[^>]*>/g, '').replace(/<[^>]+>/g, '').trim()) {
    if (!cover) {
      const m = chapters[0].html.match(/data-asset="([^"]+)"/)
      if (m && assets[m[1]]) cover = assets[m[1]]
    }
    chapters.shift()
  }

  return { title, author, language, cover, chapters, assets }
}

export function guessMime(p: string) {
  const ext = p.split('.').pop()?.toLowerCase()
  return (
    {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      gif: 'image/gif',
      webp: 'image/webp',
      svg: 'image/svg+xml',
      avif: 'image/avif',
      bmp: 'image/bmp',
    }[ext || ''] || 'application/octet-stream'
  )
}

export { XLINK }
