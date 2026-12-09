import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { escapeHtml } from './sanitize'
import type { ParsedBook } from './index'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export type PdfDoc = Awaited<ReturnType<typeof pdfjs.getDocument>['promise']>


const tasks = new WeakMap<object, { destroy: () => Promise<void> }>()

export async function openPdf(data: ArrayBuffer) {
  const task = pdfjs.getDocument({ data: new Uint8Array(data) })
  const doc = await task.promise
  tasks.set(doc, task)
  return doc
}

export async function destroyPdf(doc: PdfDoc) {
  await tasks.get(doc)?.destroy()
}

interface Line {
  text: string
  x: number
  y: number
  w: number
  h: number
}

type TextItemLike = { str: string; transform: number[]; width: number; height: number; hasEOL?: boolean }

/** Turn the positioned text items of one page into paragraphs */
function pageToParagraphs(items: TextItemLike[]): string[] {
  const lines: Line[] = []
  let cur: Line | null = null
  for (const it of items) {
    if (!('str' in it)) continue
    const x = it.transform[4]
    const y = it.transform[5]
    const h = Math.abs(it.transform[3]) || it.height || 10
    if (cur && Math.abs(cur.y - y) < h * 0.5) {
      // same line
      const gap = x - (cur.x + cur.w)
      cur.text += (gap > h * 0.15 && !cur.text.endsWith(' ') && !it.str.startsWith(' ') ? ' ' : '') + it.str
      cur.w = Math.max(cur.w, x + it.width - cur.x)
    } else {
      if (cur && cur.text.trim()) lines.push(cur)
      cur = { text: it.str, x, y, w: it.width, h }
    }
    if (it.hasEOL) {
      if (cur && cur.text.trim()) lines.push(cur)
      cur = null
    }
  }
  if (cur && cur.text.trim()) lines.push(cur)
  if (!lines.length) return []

  // drop running headers / page numbers
  const clean = lines.filter((l, i) => {
    const t = l.text.trim()
    if (/^\d{1,4}$/.test(t)) return false
    if ((i === 0 || i === lines.length - 1) && t.length < 4) return false
    return true
  })
  if (!clean.length) return []

  const gaps: number[] = []
  for (let i = 1; i < clean.length; i++) {
    const g = clean[i - 1].y - clean[i].y
    if (g > 0) gaps.push(g)
  }
  gaps.sort((a, b) => a - b)
  const med = gaps[Math.floor(gaps.length / 2)] || 14
  const maxW = Math.max(...clean.map((l) => l.w))
  const minX = Math.min(...clean.map((l) => l.x))

  const paras: string[] = []
  let buf = ''
  for (let i = 0; i < clean.length; i++) {
    const l = clean[i]
    const t = l.text.replace(/\s+/g, ' ').trim()
    if (!buf) buf = t
    else if (buf.endsWith('-') && /^[a-z]/.test(t)) buf = buf.slice(0, -1) + t
    else buf += ' ' + t
    const next = clean[i + 1]
    if (!next) break
    const gap = l.y - next.y
    const shortLine = l.w < maxW * 0.72 && /[.!?:"”’)]$/.test(t)
    const indented = next.x > minX + 8 && next.x - minX < maxW * 0.2
    const bigGap = gap > med * 1.45 || gap < 0
    if (bigGap || shortLine || (indented && /[.!?"”]$/.test(t))) {
      paras.push(buf)
      buf = ''
    }
  }
  if (buf) paras.push(buf)
  return paras
}

export async function parsePdf(buf: ArrayBuffer, onProgress?: (p: number) => void): Promise<ParsedBook> {
  const doc = await openPdf(buf.slice(0))
  const meta = await doc.getMetadata().catch(() => null)
  const info = (meta?.info || {}) as Record<string, string>
  const n = doc.numPages

  // chapter boundaries from outline
  let bounds: { page: number; title: string }[] = []
  try {
    const outline = await doc.getOutline()
    if (outline && outline.length >= 2) {
      for (const o of outline) {
        let dest = o.dest
        if (typeof dest === 'string') dest = await doc.getDestination(dest)
        if (Array.isArray(dest) && dest[0]) {
          const idx = await doc.getPageIndex(dest[0] as Parameters<typeof doc.getPageIndex>[0])
          bounds.push({ page: idx + 1, title: o.title })
        }
      }
      bounds = bounds.filter((b, i, a) => i === 0 || b.page > a[i - 1].page)
    }
  } catch {
    bounds = []
  }
  if (bounds.length < 2) {
    bounds = []
    const step = n > 60 ? 15 : 10
    for (let p = 1; p <= n; p += step) bounds.push({ page: p, title: `Halaman ${p}–${Math.min(n, p + step - 1)}` })
  } else if (bounds[0].page > 1) {
    bounds.unshift({ page: 1, title: 'Pembuka' })
  }

  const pageHtml: string[] = []
  let textPages = 0
  for (let p = 1; p <= n; p++) {
    const page = await doc.getPage(p)
    const tc = await page.getTextContent()
    const paras = pageToParagraphs(tc.items as TextItemLike[])
    const chars = paras.join('').length
    let html = `<div class="pdf-page-mark" data-page="${p}" data-ui="1"></div>`
    if (chars < 40) {
      html += `<figure class="pdf-figure" data-pdfpage="${p}"></figure>`
    } else {
      textPages++
      html += paras.map((t) => `<p>${escapeHtml(t)}</p>`).join('')
    }
    pageHtml.push(html)
    page.cleanup()
    onProgress?.(p / n)
  }

  const chapters = bounds.map((b, i) => {
    const end = (bounds[i + 1]?.page ?? n + 1) - 1
    return { title: b.title, html: pageHtml.slice(b.page - 1, end).join('') }
  })

  // cover from page 1
  let cover: Blob | undefined
  try {
    const page = await doc.getPage(1)
    const vp = page.getViewport({ scale: 1 })
    const scale = 420 / vp.width
    const v2 = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(v2.width)
    canvas.height = Math.round(v2.height)
    await page.render({ canvas, viewport: v2 }).promise
    cover = await new Promise<Blob | undefined>((r) => canvas.toBlob((b) => r(b || undefined), 'image/jpeg', 0.85))
  } catch {
    /* ignore */
  }
  await destroyPdf(doc)

  return {
    title: info.Title?.trim() || '',
    author: info.Author?.trim() || '',
    cover,
    chapters,
    assets: {},
    scanned: textPages < n * 0.3,
  }
}
