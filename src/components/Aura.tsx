import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { world } from './Mascot'

/* ------------------------------------------------------------------ */
/* Aura — a living, generative orb.                                    */
/* Soft colour blobs that drift and morph (blurred layer) under a set  */
/* of flowing line-art rings (crisp layer). Breathes, leans toward the */
/* finger, and can pace a breathing exercise.                          */
/* ------------------------------------------------------------------ */

const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** breathing clock shared with callers: 4s in, 2s hold, 6s out */
export const BREATH = { inn: 4000, hold: 2000, out: 6000 }
const CYCLE = BREATH.inn + BREATH.hold + BREATH.out
export function breathAt(ms: number): { phase: 'in' | 'hold' | 'out'; v: number } {
  const t = ms % CYCLE
  const ease = (x: number) => 0.5 - Math.cos(Math.PI * x) / 2
  if (t < BREATH.inn) return { phase: 'in', v: ease(t / BREATH.inn) }
  if (t < BREATH.inn + BREATH.hold) return { phase: 'hold', v: 1 }
  return { phase: 'out', v: 1 - ease((t - BREATH.inn - BREATH.hold) / BREATH.out) }
}

/** cheap smooth pseudo-noise: a few detuned sines */
function wob(a: number, t: number, seed: number) {
  return (
    Math.sin(a * 2 + t * 0.9 + seed) * 0.5 +
    Math.sin(a * 3 - t * 0.6 + seed * 2.1) * 0.3 +
    Math.sin(a * 5 + t * 1.3 + seed * 3.7) * 0.2
  )
}

function hexA(hex: string, a: number) {
  let h = hex.replace('#', '')
  if (h.length === 3) h = h.replace(/./g, (c) => c + c)
  const n = parseInt(h, 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

export function Aura({
  colors,
  size = 300,
  energy = 0.5,
  rings = true,
  breathe = false,
  line = 'rgba(255,255,255,.55)',
  className = '',
  style,
  children,
}: {
  colors: [string, string, string]
  size?: number | string
  /** 0 = still and slow, 1 = lively */
  energy?: number
  rings?: boolean
  /** pace a 4-2-6 breathing cycle (the orb swells and settles) */
  breathe?: boolean
  line?: string
  className?: string
  style?: CSSProperties
  children?: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const blobC = useRef<HTMLCanvasElement>(null)
  const lineC = useRef<HTMLCanvasElement>(null)
  const live = useRef({ colors, energy, breathe, line })
  live.current = { colors, energy, breathe, line }

  useEffect(() => {
    const el = box.current!
    const bc = blobC.current!
    const lc = lineC.current!
    const bx = bc.getContext('2d')!
    const lx = lc.getContext('2d')!
    let w = 0
    let raf = 0
    let visible = true
    const lean = { x: 0, y: 0 }
    const t0 = performance.now()

    const fit = () => {
      const dpr = Math.min(2, devicePixelRatio || 1)
      w = el.clientWidth
      for (const c of [bc, lc]) {
        c.width = Math.round(w * dpr)
        c.height = Math.round(w * dpr)
      }
      bx.setTransform(dpr, 0, 0, dpr, 0, 0)
      lx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)

    const frame = (now: number) => {
      raf = 0
      const L = live.current
      const t = ((now - t0) / 1000) * (0.25 + L.energy * 0.75)
      const c = w / 2
      const br = L.breathe ? breathAt(now - t0).v : 0.5 + Math.sin((now - t0) / 2600) * 0.5
      const scale = L.breathe ? 0.78 + br * 0.22 : 0.94 + br * 0.04

      // lean gently toward the finger
      const r = el.getBoundingClientRect()
      const tx = Math.max(-1, Math.min(1, (world.x - (r.left + r.width / 2)) / (innerWidth / 1.4)))
      const ty = Math.max(-1, Math.min(1, (world.y - (r.top + r.height / 2)) / (innerHeight / 1.4)))
      lean.x += (tx - lean.x) * 0.04
      lean.y += (ty - lean.y) * 0.04

      /* ---- colour blobs ---- */
      bx.clearRect(0, 0, w, w)
      bx.globalCompositeOperation = 'source-over'
      const R = c * 0.8 * scale
      L.colors.forEach((col, i) => {
        const ang = t * (0.35 + i * 0.12) + i * 2.1
        const ox = Math.cos(ang) * R * 0.22 + lean.x * R * 0.12 * (i + 1)
        const oy = Math.sin(ang * 1.3) * R * 0.2 + lean.y * R * 0.12 * (i + 1)
        const rr = R * (0.78 - i * 0.1)
        bx.beginPath()
        const N = 48
        for (let k = 0; k <= N; k++) {
          const a = (k / N) * Math.PI * 2
          const rad = rr * (1 + wob(a, t * 1.4, i * 1.7) * (0.08 + L.energy * 0.08))
          const x = c + ox + Math.cos(a) * rad
          const y = c + oy + Math.sin(a) * rad
          if (k === 0) bx.moveTo(x, y)
          else bx.lineTo(x, y)
        }
        const g = bx.createRadialGradient(c + ox - rr * 0.3, c + oy - rr * 0.3, rr * 0.1, c + ox, c + oy, rr * 1.1)
        g.addColorStop(0, hexA(col, 0.95))
        g.addColorStop(1, hexA(col, 0.55))
        bx.fillStyle = g
        bx.fill()
      })

      /* ---- flowing line-art rings ---- */
      lx.clearRect(0, 0, w, w)
      if (rings) {
        lx.strokeStyle = L.line
        const n = 5
        for (let j = 0; j < n; j++) {
          const base = c * (0.56 + j * 0.095) * scale
          lx.globalAlpha = 0.85 - j * 0.14
          lx.lineWidth = 1.1
          lx.beginPath()
          const N = 120
          for (let k = 0; k <= N; k++) {
            const a = (k / N) * Math.PI * 2
            const amp = c * (0.018 + j * 0.008) * (0.6 + L.energy)
            const rad = base + wob(a * (1 + j * 0.25), t * (1.1 + j * 0.15), j * 0.9) * amp
            const x = c + lean.x * j * 2.4 + Math.cos(a) * rad
            const y = c + lean.y * j * 2.4 + Math.sin(a) * rad
            if (k === 0) lx.moveTo(x, y)
            else lx.lineTo(x, y)
          }
          lx.stroke()
        }
        lx.globalAlpha = 1
      }

      if (visible && !reduced && !document.hidden) raf = requestAnimationFrame(frame)
    }

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (visible && !raf) raf = requestAnimationFrame(frame)
    })
    io.observe(el)
    const vis = () => !document.hidden && visible && !raf && (raf = requestAnimationFrame(frame))
    document.addEventListener('visibilitychange', vis)
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      io.disconnect()
      ro.disconnect()
      document.removeEventListener('visibilitychange', vis)
    }
  }, [rings])

  return (
    <div ref={box} className={`aura ${className}`} style={{ width: size, ...style }}>
      <canvas ref={blobC} className="aura-blobs" />
      <canvas ref={lineC} className="aura-lines" />
      {children && <div className="aura-core">{children}</div>}
    </div>
  )
}
