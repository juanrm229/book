import JSZip from 'jszip'
import { escapeHtml, sanitizeToHtml, splitByHeadings } from './sanitize'
import { dataUrlToBlob, prettyName } from './text'
import { guessMime } from './epub'
import type { ParsedBook } from './index'

/* ------------------------------- DOCX ------------------------------- */
export async function parseDocx(buf: ArrayBuffer, name: string): Promise<ParsedBook> {
  const mammoth = await import('mammoth')
  const res = await mammoth.convertToHtml({ arrayBuffer: buf })
  const doc = new DOMParser().parseFromString(`<body>${res.value}</body>`, 'text/html')
  const assets: Record<string, Blob> = {}
  const html = sanitizeToHtml(doc.body, {
    image: (src) => {
      if (!src.startsWith('data:')) return undefined
      const key = 'img' + Object.keys(assets).length
      assets[key] = dataUrlToBlob(src)
      return key
    },
  })
  const title = doc.querySelector('h1')?.textContent?.trim() || prettyName(name)
  return { title, author: '', chapters: splitByHeadings(html, title), assets }
}

/* -------------------------------- FB2 ------------------------------- */
export function parseFb2(raw: string, name: string): ParsedBook {
  const doc = new DOMParser().parseFromString(raw, 'application/xml')
  const q = (root: Element | Document, n: string) => Array.from(root.getElementsByTagName('*')).filter((e) => e.localName === n)
  const desc = q(doc, 'title-info')[0]
  const title = (desc && q(desc, 'book-title')[0]?.textContent?.trim()) || prettyName(name)
  const authorEl = desc && q(desc, 'author')[0]
  const author = authorEl
    ? ['first-name', 'middle-name', 'last-name'].map((k) => q(authorEl, k)[0]?.textContent?.trim()).filter(Boolean).join(' ')
    : ''

  const assets: Record<string, Blob> = {}
  for (const b of q(doc, 'binary')) {
    const id = b.getAttribute('id')
    const type = b.getAttribute('content-type') || 'image/jpeg'
    if (id) assets[id] = dataUrlToBlob(`data:${type};base64,${(b.textContent || '').replace(/\s+/g, '')}`)
  }
  const href = (el: Element) => (el.getAttribute('l:href') || el.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || el.getAttribute('href') || '').replace(/^#/, '')

  const conv = (el: Element): string => {
    const kids = Array.from(el.childNodes)
      .map((c) => (c.nodeType === 3 ? escapeHtml(c.textContent || '') : c.nodeType === 1 ? conv(c as Element) : ''))
      .join('')
    switch (el.localName) {
      case 'p':
      case 'v':
        return `<p>${kids}</p>`
      case 'emphasis':
        return `<em>${kids}</em>`
      case 'strong':
        return `<strong>${kids}</strong>`
      case 'title':
        return `<h2>${Array.from(el.children).map((c) => c.textContent).join(' — ')}</h2>`
      case 'subtitle':
        return `<h3>${kids}</h3>`
      case 'epigraph':
      case 'cite':
        return `<blockquote>${kids}</blockquote>`
      case 'empty-line':
        return '<br>'
      case 'image': {
        const id = href(el)
        return assets[id] ? `<img data-asset="${escapeHtml(id)}">` : ''
      }
      case 'section':
        return kids
      default:
        return kids
    }
  }

  const bodies = q(doc, 'body').filter((b) => b.getAttribute('name') !== 'notes')
  const chapters: { title: string; html: string }[] = []
  for (const body of bodies) {
    const sections = Array.from(body.children).filter((c) => c.localName === 'section')
    if (!sections.length) chapters.push({ title, html: conv(body) })
    for (const s of sections) {
      const t = q(s, 'title')[0]?.textContent?.replace(/\s+/g, ' ').trim() || `Bagian ${chapters.length + 1}`
      chapters.push({ title: t.slice(0, 100), html: conv(s) })
    }
  }
  const coverId = desc && q(desc, 'coverpage')[0] && q(q(desc, 'coverpage')[0], 'image')[0]
  const cover = coverId ? assets[href(coverId)] : undefined
  return { title, author, cover, chapters: chapters.length ? chapters : splitByHeadings('<p></p>', title), assets }
}

/* -------------------------------- CBZ ------------------------------- */
export async function parseCbz(buf: ArrayBuffer, name: string): Promise<ParsedBook> {
  const zip = await JSZip.loadAsync(buf)
  const files = Object.values(zip.files)
    .filter((f) => !f.dir && /\.(jpe?g|png|gif|webp|avif)$/i.test(f.name) && !f.name.startsWith('__MACOSX'))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  const assets: Record<string, Blob> = {}
  for (const f of files) assets[f.name] = new Blob([await f.async('arraybuffer')], { type: guessMime(f.name) })
  const chapters: { title: string; html: string }[] = []
  const per = 24
  for (let i = 0; i < files.length; i += per) {
    const slice = files.slice(i, i + per)
    chapters.push({
      title: `Halaman ${i + 1}–${i + slice.length}`,
      html: slice.map((f) => `<figure class="comic-page"><img data-asset="${escapeHtml(f.name)}"></figure>`).join(''),
    })
  }
  return { title: prettyName(name), author: '', cover: files[0] ? assets[files[0].name] : undefined, chapters, assets, comic: true }
}
