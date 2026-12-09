/* DOM utilities for the reader: text offsets, highlights, word lookup */

const BLOCK_SEL = 'p,h1,h2,h3,h4,h5,h6,li,pre,figure,dt,dd,blockquote,td,th'

function walker(root: Node) {
  return document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      return (n.parentElement?.closest('[data-ui]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) as number
    },
  })
}

/** Plain text of an element, skipping injected UI (translations etc.) */
export function textOf(root: Node) {
  const w = walker(root)
  let s = ''
  let n: Node | null
  while ((n = w.nextNode())) s += n.textContent || ''
  return s
}

/** Character offset of (node, offset) within root's text */
export function offsetOf(root: Node, node: Node, offset: number) {
  const w = walker(root)
  let total = 0
  let n: Node | null
  if (node.nodeType !== Node.TEXT_NODE) {
    // element boundary: count text before child[offset]
    const r = document.createRange()
    r.setStart(root, 0)
    r.setEnd(node, offset)
    const frag = r.cloneContents()
    return textOf(frag).length
  }
  while ((n = w.nextNode())) {
    if (n === node) return total + offset
    total += (n.textContent || '').length
  }
  return total
}

export function rangeFromOffsets(root: Node, start: number, end: number): Range | null {
  const w = walker(root)
  let total = 0
  let n: Node | null
  const r = document.createRange()
  let started = false
  while ((n = w.nextNode())) {
    const len = (n.textContent || '').length
    if (!started && start <= total + len) {
      r.setStart(n, Math.max(0, start - total))
      started = true
    }
    if (started && end <= total + len) {
      r.setEnd(n, Math.max(0, end - total))
      return r
    }
    total += len
  }
  return started ? r : null
}

/** Wrap text in [start,end) with elements produced by make() */
export function wrapOffsets(root: Node, start: number, end: number, make: () => HTMLElement) {
  const w = walker(root)
  const targets: { node: Text; s: number; e: number }[] = []
  let total = 0
  let n: Node | null
  while ((n = w.nextNode())) {
    const len = (n.textContent || '').length
    const s = Math.max(start, total)
    const e = Math.min(end, total + len)
    if (s < e) targets.push({ node: n as Text, s: s - total, e: e - total })
    total += len
    if (total >= end) break
  }
  for (const t of targets) {
    let node = t.node
    if (t.e < node.length) node.splitText(t.e)
    if (t.s > 0) node = node.splitText(t.s)
    if (!node.textContent?.trim() && node.parentElement?.closest('table,ul,ol')) continue
    const el = make()
    node.parentNode!.insertBefore(el, node)
    el.appendChild(node)
  }
}

export function unwrap(root: Element, selector: string) {
  root.querySelectorAll(selector).forEach((el) => {
    const parent = el.parentNode!
    while (el.firstChild) parent.insertBefore(el.firstChild, el)
    parent.removeChild(el)
    parent.normalize()
  })
}

/** Mark leaf block elements with data-pi indices */
export function indexBlocks(root: Element) {
  const all = Array.from(root.querySelectorAll<HTMLElement>(BLOCK_SEL)).filter((el) => !el.closest('[data-ui]'))
  const leaves = all.filter((el) => !el.querySelector(BLOCK_SEL) || el.tagName === 'FIGURE')
  const uniq = leaves.filter((el) => !leaves.some((o) => o !== el && o.contains(el)))
  uniq.forEach((el, i) => (el.dataset.pi = String(i)))
  return uniq
}

/* ------------------------------------------------------------------ */
/* Word under the finger                                               */
/* ------------------------------------------------------------------ */
const WORDCH = /[\p{L}\p{M}\p{N}'’-]/u

function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const d = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
    caretRangeFromPoint?: (x: number, y: number) => Range | null
  }
  if (d.caretPositionFromPoint) {
    const p = d.caretPositionFromPoint(x, y)
    return p ? { node: p.offsetNode, offset: p.offset } : null
  }
  const r = d.caretRangeFromPoint?.(x, y)
  return r ? { node: r.startContainer, offset: r.startOffset } : null
}

export interface WordHit {
  word: string
  range: Range
  sentence: string
  block: HTMLElement | null
}

export function wordAt(x: number, y: number, root: Element): WordHit | null {
  const c = caretAt(x, y)
  if (!c || c.node.nodeType !== Node.TEXT_NODE || !root.contains(c.node)) return null
  if (c.node.parentElement?.closest('[data-ui],a')) return null
  const t = c.node.textContent || ''
  let s = c.offset
  let e = c.offset
  while (s > 0 && WORDCH.test(t[s - 1])) s--
  while (e < t.length && WORDCH.test(t[e])) e++
  while (s < e && /['’-]/.test(t[s])) s++
  while (e > s && /['’-]/.test(t[e - 1])) e--
  if (e - s < 1 || !/\p{L}/u.test(t.slice(s, e))) return null
  const range = document.createRange()
  range.setStart(c.node, s)
  range.setEnd(c.node, e)
  // make sure the finger is really on the word, not in a margin
  const hit = Array.from(range.getClientRects()).some((r) => x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 6 && y <= r.bottom + 6)
  if (!hit) return null
  const block = c.node.parentElement?.closest<HTMLElement>('[data-pi]') || null
  let sentence = t
  if (block) {
    const bt = textOf(block)
    const off = offsetOf(block, c.node, s)
    sentence = sentenceAround(bt, off)
  }
  return { word: t.slice(s, e), range, sentence, block }
}

export function sentenceAround(text: string, at: number) {
  let s = at
  while (s > 0 && !/[.!?…]["”’)]?\s$/.test(text.slice(Math.max(0, s - 3), s))) s--
  let e = at
  while (e < text.length && !/[.!?…]/.test(text[e])) e++
  while (e < text.length && /[.!?…"”’)]/.test(text[e])) e++
  return text.slice(s, e).trim().slice(0, 600)
}

/* ------------------------------------------------------------------ */
/* CSS Custom Highlight API (temporary word / search highlight)        */
/* ------------------------------------------------------------------ */
type HighlightCtor = new (...r: Range[]) => unknown
type HighlightRegistry = { set: (k: string, v: unknown) => void; delete: (k: string) => void }

export function flash(name: string, range: Range | null) {
  const H = (window as unknown as { Highlight?: HighlightCtor }).Highlight
  const reg = (CSS as unknown as { highlights?: HighlightRegistry }).highlights
  if (!H || !reg) return
  if (range) reg.set(name, new H(range))
  else reg.delete(name)
}
