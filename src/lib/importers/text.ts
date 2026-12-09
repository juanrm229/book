import { escapeHtml, sanitizeToHtml, splitByHeadings } from './sanitize'
import type { ParsedBook } from './index'

const CHAPTER_RE = /^\s*((chapter|bab|part|bagian|book|buku|prologue|prolog|epilogue|epilog)\b[\s\w.:\-–—'’]{0,60}|[IVXLC]{1,7}\.?|\d{1,3}\.)\s*$/i

/** Plain text → chapters. Handles hard-wrapped Gutenberg-style text. */
export function parseTxt(raw: string, name: string): ParsedBook {
  const text = raw.replace(/\r\n?/g, '\n').replace(/\t/g, '    ')
  const blocks = text.split(/\n\s*\n/)
  const chapters: { title: string; html: string }[] = []
  let cur = { title: 'Awal', parts: [] as string[] }
  let title = ''
  let author = ''

  for (const b of blocks) {
    const lines = b.split('\n').map((l) => l.trim()).filter(Boolean)
    if (!lines.length) continue
    if (!title && /^title:/i.test(lines[0])) title = lines[0].replace(/^title:\s*/i, '')
    if (!author) {
      const a = lines.find((l) => /^author:/i.test(l))
      if (a) author = a.replace(/^author:\s*/i, '')
    }
    if (lines.length <= 2 && CHAPTER_RE.test(lines[0])) {
      if (cur.parts.length) chapters.push({ title: cur.title, html: cur.parts.join('') })
      const t = lines.join(' — ')
      cur = { title: t.slice(0, 100), parts: [`<h2>${escapeHtml(t)}</h2>`] }
      continue
    }
    // join hard-wrapped lines unless it looks like verse (many short lines)
    const avg = lines.reduce((s, l) => s + l.length, 0) / lines.length
    const verse = lines.length > 2 && avg < 45
    const body = verse ? lines.map(escapeHtml).join('<br>') : escapeHtml(lines.join(' ').replace(/(\w)- (\w)/g, '$1$2'))
    cur.parts.push(`<p>${body}</p>`)
  }
  if (cur.parts.length) chapters.push({ title: cur.title, html: cur.parts.join('') })

  return {
    title: title || prettyName(name),
    author: author || '',
    chapters: chapters.length > 1 ? chapters : autoSplit(chapters[0]?.html || '<p></p>'),
    assets: {},
  }
}

function autoSplit(html: string) {
  if (html.length < 60000) return [{ title: 'Bagian 1', html }]
  const paras = html.split('</p>').filter(Boolean)
  const out: { title: string; html: string }[] = []
  let buf = ''
  for (const p of paras) {
    buf += p + '</p>'
    if (buf.length > 40000) {
      out.push({ title: `Bagian ${out.length + 1}`, html: buf })
      buf = ''
    }
  }
  if (buf) out.push({ title: `Bagian ${out.length + 1}`, html: buf })
  return out
}

export function prettyName(name: string) {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Minimal Markdown → HTML (headings, emphasis, lists, quotes, code, rules, links) */
export function markdownToHtml(md: string) {
  const lines = md.replace(/\r\n?/g, '\n').split('\n')
  const out: string[] = []
  let list: 'ul' | 'ol' | null = null
  let para: string[] = []
  let code: string[] | null = null
  const inline = (s: string) =>
    escapeHtml(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/__([^_]+)__/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
      .replace(/(^|\W)_([^_\n]+)_(?=\W|$)/g, '$1<em>$2</em>')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2">$1</a>')
  const flushPara = () => {
    if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`)
    para = []
  }
  const closeList = () => {
    if (list) out.push(`</${list}>`)
    list = null
  }
  for (const line of lines) {
    if (code) {
      if (/^```/.test(line)) {
        out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`)
        code = null
      } else code.push(line)
      continue
    }
    if (/^```/.test(line)) {
      flushPara()
      closeList()
      code = []
      continue
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/)
    if (h) {
      flushPara()
      closeList()
      out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`)
      continue
    }
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
      flushPara()
      closeList()
      out.push('<hr>')
      continue
    }
    const li = line.match(/^\s*([-*+]|\d+[.)])\s+(.*)$/)
    if (li) {
      flushPara()
      const t = /\d/.test(li[1]) ? 'ol' : 'ul'
      if (list !== t) {
        closeList()
        out.push(`<${t}>`)
        list = t
      }
      out.push(`<li>${inline(li[2])}</li>`)
      continue
    }
    const q = line.match(/^>\s?(.*)$/)
    if (q) {
      flushPara()
      closeList()
      out.push(`<blockquote><p>${inline(q[1])}</p></blockquote>`)
      continue
    }
    if (!line.trim()) {
      flushPara()
      closeList()
      continue
    }
    closeList()
    para.push(line.trim())
  }
  flushPara()
  closeList()
  return out.join('\n').replace(/<\/blockquote>\n<blockquote>/g, '')
}

export function parseMarkdown(raw: string, name: string): ParsedBook {
  const html = markdownToHtml(raw)
  const firstH1 = raw.match(/^#\s+(.+)$/m)?.[1]
  return { title: firstH1 || prettyName(name), author: '', chapters: splitByHeadings(html, prettyName(name)), assets: {} }
}

export function parseHtmlDoc(raw: string, name: string): ParsedBook {
  const doc = new DOMParser().parseFromString(raw, 'text/html')
  const assets: Record<string, Blob> = {}
  const html = sanitizeToHtml(doc.body, {
    image: (src) => {
      if (src.startsWith('data:')) {
        const key = 'img' + Object.keys(assets).length
        assets[key] = dataUrlToBlob(src)
        return key
      }
      return undefined
    },
  })
  const title = doc.title || doc.querySelector('h1')?.textContent?.trim() || prettyName(name)
  const author = doc.querySelector('meta[name=author]')?.getAttribute('content') || ''
  return { title, author, chapters: splitByHeadings(html, title), assets }
}

export function dataUrlToBlob(url: string) {
  const [head, data] = url.split(',')
  const mime = head.match(/data:([^;]+)/)?.[1] || 'application/octet-stream'
  const bin = head.includes('base64') ? atob(data) : decodeURIComponent(data)
  const arr = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
  return new Blob([arr], { type: mime })
}
