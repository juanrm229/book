import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { blobUrl } from '../lib/store'
import { isLight, shade } from '../lib/color'
import type { BookMeta } from '../lib/types'
import { Mascot, shapeFor, world } from './Mascot'

/** Poster-style cover for books that ship without one */
export function GeneratedCover({ book, compact = false }: { book: Pick<BookMeta, 'id' | 'title' | 'author' | 'color'>; compact?: boolean }) {
  const light = isLight(book.color)
  const len = book.title.length
  const fs = len < 12 ? 2.1 : len < 24 ? 1.6 : len < 40 ? 1.25 : 1
  return (
    <div className="gen-cover" style={{ background: book.color, color: light ? '#141414' : '#fff' }}>
      <div className="gen-title" style={{ fontSize: `${fs}em` }}>
        {book.title}
      </div>
      {!compact && <div className="gen-author">{book.author}</div>}
      <div className="gen-mascot">
        <Mascot shape={shapeFor(book.id)} color={shade(book.color, light ? -0.25 : 0.25)} mood="calm" size="100%" track={false} blink={false} shadow={false} bounce={false} />
      </div>
    </div>
  )
}

export function Cover({ book, className = '', style }: { book: BookMeta; className?: string; style?: CSSProperties }) {
  const url = blobUrl(book.cover)
  return (
    <div className={`cover ${className}`} style={style}>
      {url ? <img src={url} alt={book.title} draggable={false} /> : <GeneratedCover book={book} compact />}
    </div>
  )
}

interface Book3DProps {
  book: BookMeta
  width?: number
  /** resting rotation in degrees */
  angle?: number
  interactive?: boolean
  float?: boolean
  open?: boolean
  className?: string
}

/** A real CSS-3D book: cover, spine, page block, top edge. Drag to spin. */
export function Book3D({ book, width = 180, angle = -28, interactive = true, float = true, open = false, className = '' }: Book3DProps) {
  const h = Math.round(width * 1.5)
  const depth = Math.max(14, Math.min(44, Math.round((book.totalChars / 600000) * 40) + 14)) * (width / 180)
  const [rot, setRot] = useState({ y: angle, x: 8 })
  const drag = useRef<{ x: number; y: number; ry: number; rx: number; v: number; lx: number; t: number } | null>(null)
  const anim = useRef(0)
  const url = blobUrl(book.cover)

  // spring back to rest
  const settle = (v: number) => {
    cancelAnimationFrame(anim.current)
    let vel = v
    const step = () => {
      setRot((r) => {
        vel = vel * 0.92 + (angle - r.y) * 0.02
        const ny = r.y + vel
        const nx = r.x + (8 - r.x) * 0.1
        if (Math.abs(vel) < 0.05 && Math.abs(angle - ny) < 0.3) return { y: angle, x: 8 }
        anim.current = requestAnimationFrame(step)
        return { y: ny, x: nx }
      })
    }
    anim.current = requestAnimationFrame(step)
  }
  useEffect(() => () => cancelAnimationFrame(anim.current), [])

  // the whole book leans toward your finger / follows the phone's tilt, with a moving glare
  const tiltRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = tiltRef.current
    if (!el || !interactive || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    let on = false
    const cur = { x: 0, y: 0 }
    const loop = () => {
      raf = 0
      const r = el.getBoundingClientRect()
      let tx = 0
      let ty = 0
      if (!drag.current) {
        if (performance.now() - world.t < 4000) {
          tx = Math.max(-1, Math.min(1, (world.x - (r.left + r.width / 2)) / 320))
          ty = Math.max(-1, Math.min(1, (world.y - (r.top + r.height / 2)) / 420))
        } else if (world.tilt) {
          tx = world.tilt.x
          ty = world.tilt.y
        }
      }
      cur.x += (tx - cur.x) * 0.08
      cur.y += (ty - cur.y) * 0.08
      el.style.transform = `rotateY(${(cur.x * 14).toFixed(2)}deg) rotateX(${(-cur.y * 10).toFixed(2)}deg)`
      el.style.setProperty('--gx', `${(50 + cur.x * 45).toFixed(1)}%`)
      el.style.setProperty('--gy', `${(30 + cur.y * 40).toFixed(1)}%`)
      if (on) raf = requestAnimationFrame(loop)
    }
    const io = new IntersectionObserver(([e]) => {
      on = e.isIntersecting
      if (on && !raf) raf = requestAnimationFrame(loop)
    })
    io.observe(el)
    return () => {
      io.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [interactive])
  useEffect(() => setRot({ y: angle, x: 8 }), [angle])

  const style = {
    '--w': `${width}px`,
    '--h': `${h}px`,
    '--d': `${depth}px`,
    '--c': book.color,
    '--c2': shade(book.color, -0.3),
    transform: `rotateX(${rot.x}deg) rotateY(${rot.y}deg)`,
  } as CSSProperties

  return (
    <div
      className={`book3d ${float ? 'b-float' : ''} ${open ? 'is-open' : ''} ${className}`}
      style={{ width, height: h }}
      onPointerDown={
        interactive
          ? (e) => {
              cancelAnimationFrame(anim.current)
              ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
              drag.current = { x: e.clientX, y: e.clientY, ry: rot.y, rx: rot.x, v: 0, lx: e.clientX, t: performance.now() }
            }
          : undefined
      }
      onPointerMove={
        interactive
          ? (e) => {
              const d = drag.current
              if (!d) return
              const now = performance.now()
              d.v = ((e.clientX - d.lx) / Math.max(1, now - d.t)) * 16 * 0.5
              d.lx = e.clientX
              d.t = now
              setRot({ y: d.ry + (e.clientX - d.x) * 0.6, x: Math.max(-30, Math.min(30, d.rx - (e.clientY - d.y) * 0.3)) })
            }
          : undefined
      }
      onPointerUp={
        interactive
          ? () => {
              const v = drag.current?.v || 0
              drag.current = null
              settle(v)
            }
          : undefined
      }
    >
      <div className="b3-tilt" ref={tiltRef}>
      <div className="b3" style={style}>
        <div className="b3-face b3-pages-front" />
        <div className="b3-face b3-cover">
          {url ? <img src={url} alt="" draggable={false} /> : <GeneratedCover book={book} />}
          <div className="b3-gloss" />
          {interactive && <div className="b3-glare" />}
        </div>
        <div className="b3-face b3-back" />
        <div className="b3-face b3-spine">
          <span>{book.title}</span>
        </div>
        <div className="b3-face b3-edge" />
        <div className="b3-face b3-top" />
        <div className="b3-face b3-bottom" />
      </div>
      </div>
      <div className="b3-shadow" />
    </div>
  )
}
