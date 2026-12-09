/**
 * Converts arbitrary (X)HTML into the small, safe subset the reader renders.
 * - Unknown elements are unwrapped (children kept), dangerous ones dropped.
 * - Only a few attributes survive.
 * - Images are turned into `data-asset` references resolved at render time.
 */

const KEEP = new Set([
  'p', 'div', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'em', 'i', 'b', 'strong', 'u', 's', 'sub', 'sup',
  'small', 'blockquote', 'pre', 'code', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'br', 'hr', 'img', 'figure',
  'figcaption', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'a', 'section', 'article', 'header',
  'footer', 'cite', 'q', 'abbr', 'mark', 'ruby', 'rt', 'rp',
])
const DROP = new Set([
  'script', 'style', 'link', 'meta', 'title', 'head', 'iframe', 'object', 'embed', 'form', 'input', 'button',
  'select', 'textarea', 'noscript', 'template', 'audio', 'video', 'canvas', 'math',
])
const RENAME: Record<string, string> = { aside: 'blockquote', nav: 'div', main: 'div', center: 'div', font: 'span', big: 'span', tt: 'code' }

export interface SanitizeCtx {
  /** resolve an image src to an asset key (or undefined to drop the image) */
  image?: (src: string) => string | undefined
  /** resolve an internal link; return e.g. "3#frag" or undefined to unlink */
  link?: (href: string) => string | undefined
}

export function sanitizeNode(src: Node, doc: Document, ctx: SanitizeCtx): Node | null {
  if (src.nodeType === Node.TEXT_NODE) return doc.createTextNode(src.textContent || '')
  if (src.nodeType !== Node.ELEMENT_NODE) return null
  const el = src as Element
  let tag = el.localName.toLowerCase()
  if (DROP.has(tag)) return null

  // SVG wrappers that only contain a raster image (common for EPUB covers)
  if (tag === 'svg') {
    const im = el.querySelector('image')
    const href = im?.getAttribute('href') || im?.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
    if (href && ctx.image) {
      const key = ctx.image(href)
      if (key) {
        const img = doc.createElement('img')
        img.setAttribute('data-asset', key)
        return img
      }
    }
    return null
  }

  if (RENAME[tag]) tag = RENAME[tag]
  const frag = doc.createDocumentFragment()
  const kids = () => {
    for (const c of Array.from(el.childNodes)) {
      const n = sanitizeNode(c, doc, ctx)
      if (n) frag.appendChild(n)
    }
  }
  if (!KEEP.has(tag)) {
    kids()
    return frag
  }

  const out = doc.createElement(tag)
  if (tag === 'img') {
    const s = el.getAttribute('src') || el.getAttribute('data-src') || ''
    const key = ctx.image?.(s)
    if (!key) return null
    out.setAttribute('data-asset', key)
    const alt = el.getAttribute('alt')
    if (alt) out.setAttribute('alt', alt)
    return out
  }
  if (tag === 'a') {
    const href = el.getAttribute('href') || ''
    if (/^https?:/i.test(href)) {
      out.setAttribute('href', href)
      out.setAttribute('target', '_blank')
      out.setAttribute('rel', 'noopener noreferrer')
    } else if (href) {
      const l = ctx.link?.(href)
      if (l) out.setAttribute('data-link', l)
    }
  }
  if (tag === 'td' || tag === 'th') {
    for (const a of ['colspan', 'rowspan']) {
      const v = el.getAttribute(a)
      if (v && /^\d+$/.test(v)) out.setAttribute(a, v)
    }
  }
  const id = el.getAttribute('id')
  if (id) out.setAttribute('data-id', id)
  // keep italic / bold intent from common class names
  const cls = (el.getAttribute('class') || '').toLowerCase()
  if (tag === 'span' && /\b(italic|emph|i)\b/.test(cls)) {
    const em = doc.createElement('em')
    out.appendChild(em)
    for (const c of Array.from(el.childNodes)) {
      const n = sanitizeNode(c, doc, ctx)
      if (n) em.appendChild(n)
    }
    return out
  }
  for (const c of Array.from(el.childNodes)) {
    const n = sanitizeNode(c, doc, ctx)
    if (n) out.appendChild(n)
  }
  // drop empty wrappers
  if ((tag === 'span' || tag === 'div') && !out.childNodes.length) return null
  return out
}

export function sanitizeToHtml(root: Element | DocumentFragment, ctx: SanitizeCtx): string {
  const doc = document.implementation.createHTMLDocument('')
  const box = doc.createElement('div')
  for (const c of Array.from(root.childNodes)) {
    const n = sanitizeNode(c, doc, ctx)
    if (n) box.appendChild(n)
  }
  collapseDivs(box)
  return box.innerHTML.replace(/\n{3,}/g, '\n\n')
}

/** Divs that only contain text behave like paragraphs */
function collapseDivs(root: Element) {
  root.querySelectorAll('div').forEach((d) => {
    const hasBlock = Array.from(d.children).some((c) => /^(p|div|h\d|ul|ol|blockquote|table|figure|pre|section|hr)$/i.test(c.tagName))
    if (!hasBlock && d.textContent?.trim()) {
      const p = d.ownerDocument.createElement('p')
      while (d.firstChild) p.appendChild(d.firstChild)
      d.replaceWith(p)
    }
  })
}

export function textLength(html: string) {
  const d = document.createElement('div')
  d.innerHTML = html
  return (d.textContent || '').replace(/\s+/g, ' ').trim().length
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

/** Split a sanitized HTML string into chapters at h1/h2 boundaries */
export function splitByHeadings(html: string, fallbackTitle: string) {
  const d = document.createElement('div')
  d.innerHTML = html
  const chapters: { title: string; html: string }[] = []
  let cur: { title: string; nodes: Node[] } = { title: fallbackTitle, nodes: [] }
  const flush = () => {
    const box = document.createElement('div')
    cur.nodes.forEach((n) => box.appendChild(n))
    if (box.textContent?.trim() || box.querySelector('img')) chapters.push({ title: cur.title, html: box.innerHTML })
  }
  // flatten one wrapper level
  let nodes = Array.from(d.childNodes)
  if (nodes.length === 1 && nodes[0] instanceof HTMLElement && /^(div|section|article)$/i.test((nodes[0] as HTMLElement).tagName)) {
    nodes = Array.from(nodes[0].childNodes)
  }
  for (const n of nodes) {
    if (n instanceof HTMLElement && /^h[12]$/i.test(n.tagName) && n.textContent?.trim()) {
      if (cur.nodes.some((x) => x.textContent?.trim())) flush()
      cur = { title: n.textContent.trim().slice(0, 120), nodes: [n] }
    } else cur.nodes.push(n)
  }
  flush()
  return chapters.length ? chapters : [{ title: fallbackTitle, html }]
}

/** Cut very long chapters into parts at paragraph boundaries for smoother rendering */
export function chunkLong(chs: { title: string; html: string }[], maxChars = 60000) {
  const out: { title: string; html: string }[] = []
  for (const c of chs) {
    if (c.html.length <= maxChars * 1.4) {
      out.push(c)
      continue
    }
    const d = document.createElement('div')
    d.innerHTML = c.html
    let part = 1
    let buf: string[] = []
    let len = 0
    for (const n of Array.from(d.childNodes)) {
      const h = n instanceof Element ? n.outerHTML : escapeHtml(n.textContent || '')
      buf.push(h)
      len += h.length
      if (len > maxChars) {
        out.push({ title: part === 1 ? c.title : `${c.title} (${part})`, html: buf.join('') })
        part++
        buf = []
        len = 0
      }
    }
    if (buf.length) out.push({ title: part === 1 ? c.title : `${c.title} (${part})`, html: buf.join('') })
  }
  return out
}
