import { useEffect, useRef, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { Files } from '../../lib/db'
import type { PdfDoc } from '../../lib/importers/pdf'

const docs = new Map<string, Promise<PdfDoc>>()

export function getPdf(bookId: string) {
  let p = docs.get(bookId)
  if (!p) {
    p = (async () => {
      const f = await Files.get(bookId)
      if (!f) throw new Error('File PDF asli tidak ditemukan')
      const { openPdf } = await import('../../lib/importers/pdf')
      return openPdf(await f.blob.arrayBuffer())
    })()
    docs.set(bookId, p)
  }
  return p
}

export function closePdf(bookId: string) {
  const p = docs.get(bookId)
  docs.delete(bookId)
  p?.then(async (d) => (await import('../../lib/importers/pdf')).destroyPdf(d)).catch(() => {})
}

export async function renderPdfPage(bookId: string, pageNo: number, cssWidth: number, canvas?: HTMLCanvasElement) {
  const doc = await getPdf(bookId)
  const page = await doc.getPage(pageNo)
  const vp1 = page.getViewport({ scale: 1 })
  const dpr = Math.min(2.5, window.devicePixelRatio || 1)
  const scale = (cssWidth / vp1.width) * dpr
  const vp = page.getViewport({ scale })
  const c = canvas || document.createElement('canvas')
  c.width = Math.round(vp.width)
  c.height = Math.round(vp.height)
  c.style.width = '100%'
  c.style.aspectRatio = `${vp.width} / ${vp.height}`
  await page.render({ canvas: c, viewport: vp }).promise
  return c
}

/** Lazily paint <figure data-pdfpage> placeholders inside the reflowed text */
export function hydratePdfFigures(root: HTMLElement, bookId: string, onPainted: () => void) {
  const figs = Array.from(root.querySelectorAll<HTMLElement>('figure[data-pdfpage]'))
  if (!figs.length) return () => {}
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        const el = e.target as HTMLElement
        io.unobserve(el)
        const w = Math.min(el.clientWidth || 600, 900)
        renderPdfPage(bookId, Number(el.dataset.pdfpage), w)
          .then((c) => {
            el.innerHTML = ''
            el.appendChild(c)
            onPainted()
          })
          .catch(() => {})
      }
    },
    { rootMargin: '200% 200%' },
  )
  figs.forEach((f) => io.observe(f))
  return () => io.disconnect()
}

/** Original-layout PDF viewer: vertical page scroller with zoom */
export function PdfOriginal({ bookId, startPage, onPage }: { bookId: string; startPage: number; onPage: (page: number, total: number) => void }) {
  const [n, setN] = useState(0)
  const [ratio, setRatio] = useState(1.414)
  const [zoom, setZoom] = useState(1)
  const box = useRef<HTMLDivElement>(null)
  const rendered = useRef(new Map<number, number>())

  useEffect(() => {
    let alive = true
    getPdf(bookId).then(async (d) => {
      const p = await d.getPage(1)
      const v = p.getViewport({ scale: 1 })
      if (!alive) return
      setRatio(v.height / v.width)
      setN(d.numPages)
    })
    return () => {
      alive = false
    }
  }, [bookId])

  useEffect(() => {
    if (!n || !box.current) return
    const el = box.current.querySelector(`[data-p="${startPage}"]`)
    el?.scrollIntoView({ block: 'start' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n])

  useEffect(() => {
    if (!n || !box.current) return
    const root = box.current
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const el = e.target as HTMLElement
          const p = Number(el.dataset.p)
          if (e.isIntersecting) {
            const w = el.clientWidth
            if ((rendered.current.get(p) || 0) >= w) continue
            rendered.current.set(p, w)
            const canvas = el.querySelector('canvas') || document.createElement('canvas')
            renderPdfPage(bookId, p, w, canvas).then(() => {
              if (!canvas.parentElement) el.appendChild(canvas)
            })
          }
        }
      },
      { root, rootMargin: '150% 0px' },
    )
    root.querySelectorAll('[data-p]').forEach((el) => io.observe(el))
    let t = 0
    const onScroll = () => {
      clearTimeout(t)
      t = window.setTimeout(() => {
        const mid = root.scrollTop + root.clientHeight / 3
        const kids = Array.from(root.querySelectorAll<HTMLElement>('[data-p]'))
        const cur = kids.find((k) => k.offsetTop + k.offsetHeight > mid)
        if (cur) onPage(Number(cur.dataset.p), n)
      }, 200)
    }
    root.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      io.disconnect()
      root.removeEventListener('scroll', onScroll)
    }
  }, [n, zoom, bookId, onPage])

  return (
    <div className="pdf-orig" ref={box}>
      <div className="pdf-pages" style={{ width: `${zoom * 100}%` }}>
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className="pdf-page" data-p={i + 1} style={{ aspectRatio: `1 / ${ratio}` }}>
            <span className="pdf-pno">{i + 1}</span>
          </div>
        ))}
      </div>
      <div className="pdf-zoom">
        <button onClick={() => (rendered.current.clear(), setZoom((z) => Math.max(1, z - 0.25)))} aria-label="Perkecil">
          <Minus size={18} />
        </button>
        <span>{Math.round(zoom * 100)}%</span>
        <button onClick={() => (rendered.current.clear(), setZoom((z) => Math.min(3, z + 0.25)))} aria-label="Perbesar">
          <Plus size={18} />
        </button>
      </div>
    </div>
  )
}
