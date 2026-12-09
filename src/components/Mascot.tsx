import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react'
import { shade } from '../lib/color'
import { tap } from '../lib/native'

export type MascotShape = 'blob' | 'cloud' | 'mountain' | 'bun' | 'drop'
export type MascotMood =
  | 'happy'
  | 'calm'
  | 'sleepy'
  | 'surprised'
  | 'sweat'
  | 'love'
  | 'focus'
  | 'wink'
  | 'sad'
  | 'star'
  | 'think'
  | 'dizzy'

export const SHAPES: MascotShape[] = ['blob', 'cloud', 'mountain', 'bun', 'drop']

/* ------------------------------------------------------------------ */
/* One shared "world" for every Lumi: finger, tilt, shakes, idleness   */
/* ------------------------------------------------------------------ */
export const world = {
  x: typeof innerWidth === 'number' ? innerWidth / 2 : 0,
  y: typeof innerHeight === 'number' ? innerHeight / 3 : 0,
  t: 0, // last pointer move
  input: typeof performance !== 'undefined' ? performance.now() : 0, // last any input
  tilt: null as null | { x: number; y: number },
  shake: -1e9,
}
const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

if (typeof window !== 'undefined') {
  const onMove = (e: PointerEvent) => {
    world.x = e.clientX
    world.y = e.clientY
    world.t = world.input = performance.now()
  }
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('pointerdown', onMove, { passive: true })
  const poke = () => (world.input = performance.now())
  window.addEventListener('keydown', poke, { passive: true })
  window.addEventListener('wheel', poke, { passive: true })
  window.addEventListener('touchstart', poke, { passive: true })
  window.addEventListener(
    'deviceorientation',
    (e) => {
      if (e.gamma == null || e.beta == null) return
      world.tilt = { x: Math.max(-1, Math.min(1, e.gamma / 28)), y: Math.max(-1, Math.min(1, (e.beta - 50) / 28)) }
    },
    { passive: true },
  )
  let lastHit = 0
  let hits = 0
  window.addEventListener(
    'devicemotion',
    (e) => {
      const a = e.acceleration
      if (!a || a.x == null) return
      const g = Math.hypot(a.x || 0, a.y || 0, a.z || 0)
      const now = performance.now()
      if (g > 18) {
        hits = now - lastHit < 400 ? hits + 1 : 1
        lastHit = now
        if (hits >= 3) world.shake = now
      }
    },
    { passive: true },
  )
}

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */
const BODY: Record<MascotShape, string> = {
  blob: 'M100 22C152 22 184 56 184 108C184 160 150 190 100 190C50 190 16 160 16 108C16 56 48 22 100 22Z',
  cloud:
    'M22 196V112C10 96 14 70 36 62C36 36 62 22 84 32C96 12 132 12 144 34C168 28 190 48 182 74C198 86 196 106 178 116V196Z',
  mountain: 'M18 196V118C18 58 56 20 100 20C144 20 182 58 182 118V196Z',
  bun: 'M8 196C8 118 46 74 100 74C154 74 192 118 192 196Z',
  drop: 'M100 14C112 40 132 52 150 74C170 98 178 116 178 136C178 172 144 194 100 194C56 194 22 172 22 136C22 116 30 98 50 74C68 52 88 40 100 14Z',
}
const FACE: Record<MascotShape, { x: number; y: number; s: number }> = {
  blob: { x: 100, y: 102, s: 1 },
  cloud: { x: 100, y: 112, s: 1.05 },
  mountain: { x: 100, y: 110, s: 1 },
  bun: { x: 100, y: 140, s: 0.9 },
  drop: { x: 100, y: 130, s: 0.95 },
}
/** where the little arms attach (distance from centre line, height) */
const ARMS: Record<MascotShape, { dx: number; y: number }> = {
  blob: { dx: 80, y: 140 },
  cloud: { dx: 77, y: 152 },
  mountain: { dx: 81, y: 152 },
  bun: { dx: 84, y: 176 },
  drop: { dx: 74, y: 152 },
}
const FOOT_Y: Record<MascotShape, number> = { blob: 190, cloud: 196, mountain: 196, bun: 196, drop: 194 }

const EXCITED: MascotMood[] = ['happy', 'love', 'star']
/** how far the eyelids rest closed for open-eyed moods */
const LID: Partial<Record<MascotMood, number>> = { calm: 0.14, sad: 0.32, think: 0.22, sweat: 0.04, surprised: 0, focus: 0.3 }

interface Props {
  shape?: MascotShape
  color?: string
  mood?: MascotMood
  size?: number | string
  /** eyes and head follow the finger / mouse / phone tilt */
  track?: boolean
  blink?: boolean
  shadow?: boolean
  headband?: boolean
  /** breathing + physics */
  bounce?: boolean
  /** little arms */
  arms?: boolean
  /** mouth moves like it is speaking */
  talking?: boolean
  /** fall asleep after a while without input */
  nap?: boolean
  /** screen point to look at instead of the finger */
  gaze?: { x: number; y: number } | null
  /** calm, flat illustration look: solid colour, no clay lighting */
  flat?: boolean
  className?: string
  style?: CSSProperties
  onTap?: () => void
  title?: string
}

type Pop = { id: number; kind: 'heart' | 'star' | 'note'; x: number; dx: number; r: number }

export function Mascot({
  shape = 'blob',
  color = '#F05A28',
  mood = 'calm',
  size = 160,
  track = true,
  blink = true,
  shadow = true,
  headband = false,
  bounce = true,
  arms = true,
  talking = false,
  nap = false,
  gaze = null,
  flat = false,
  className = '',
  style,
  onTap,
  title,
}: Props) {
  const id = useId().replace(/:/g, '')
  const svgRef = useRef<SVGSVGElement>(null)
  const [tapMood, setTapMood] = useState<MascotMood | null>(null)
  const [state, setState] = useState<'awake' | 'asleep' | 'waking' | 'dizzy'>('awake')
  const [pops, setPops] = useState<Pop[]>([])
  const live = useRef({ talking, gaze, state, mood, kick: 0, wave: -1e9 })
  live.current.talking = talking
  live.current.gaze = gaze
  live.current.state = state
  const face = FACE[shape]
  const arm = ARMS[shape]
  const footY = FOOT_Y[shape]

  const m: MascotMood =
    state === 'dizzy' ? 'dizzy' : tapMood || (state === 'asleep' ? 'sleepy' : state === 'waking' ? 'surprised' : mood)
  live.current.mood = m

  /* ---------------- the animation loop (no React re-renders) ---------------- */
  useEffect(() => {
    const svg = svgRef.current
    if (!svg || (!track && !bounce && !blink)) return
    const q = <T extends Element>(s: string) => svg.querySelector<T>(s)
    const qa = <T extends Element>(s: string) => Array.from(svg.querySelectorAll<T>(s))

    const s = { lx: 0, ly: 0, sq: 0, sqv: 0, wx: 0, wy: 0, wanderAt: 0, blinkAt: performance.now() + 1500, blinkT: -1, mouth: 0 }
    let raf = 0
    let visible = false
    let last = performance.now()

    const frame = (now: number) => {
      raf = 0
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const L = live.current
      const r = svg.getBoundingClientRect()
      const unit = r.width / 200 // px per user unit
      const ox = r.left
      const oy = r.top

      // --- naps & shakes
      if (track && now - world.shake < 2200 && L.state !== 'dizzy') setState('dizzy')
      else if (L.state === 'dizzy' && now - world.shake > 2200) setState('awake')
      else if (nap && L.state === 'awake' && now - world.input > 32000) setState('asleep')
      else if (L.state === 'asleep' && now - world.input < 400) {
        setState('waking')
        setTimeout(() => setState('awake'), 900)
      }

      // --- where to look
      const target = L.gaze || (now - world.t < 4500 ? { x: world.x, y: world.y } : null)
      let tx = 0
      let ty = 0
      const fcx = ox + face.x * unit
      const fcy = oy + face.y * unit
      if (track && target) {
        const vx = target.x - fcx
        const vy = target.y - fcy
        const d = Math.hypot(vx, vy) || 1
        const k = Math.min(1, d / (r.width * 1.1))
        tx = (vx / d) * k
        ty = (vy / d) * k
      } else if (track && world.tilt) {
        tx = world.tilt.x
        ty = world.tilt.y
      } else if (track || bounce) {
        if (now > s.wanderAt) {
          const still = Math.random() < 0.4
          s.wx = still ? 0 : (Math.random() * 2 - 1) * (track ? 1 : 0.35)
          s.wy = still ? 0 : (Math.random() * 1.4 - 0.5) * (track ? 1 : 0.35)
          s.wanderAt = now + 1400 + Math.random() * 2800
        }
        tx = s.wx
        ty = s.wy
      }
      if (L.state === 'asleep') {
        tx = 0
        ty = 0.4
      }
      const ease = 1 - Math.exp(-dt * (reduced ? 30 : 9))
      s.lx += (tx - s.lx) * ease
      s.ly += (ty - s.ly) * ease

      // --- squash & stretch spring + breathing
      if (L.kick) {
        s.sqv += L.kick
        L.kick = 0
      }
      s.sqv += (-170 * s.sq - 11 * s.sqv) * dt
      s.sq += s.sqv * dt
      const breath = bounce && !reduced ? Math.sin((now / (L.state === 'asleep' ? 4200 : 3300)) * Math.PI * 2) * (L.state === 'asleep' ? 0.035 : 0.02) : 0
      const sy = 1 + breath + s.sq
      const sx = 1 - (breath + s.sq) * 0.65
      const hop = Math.max(0, s.sq) * 22
      const lean = bounce && !reduced ? s.lx * -6 : 0

      const root = q<SVGGElement>('.m-root')
      root?.setAttribute(
        'transform',
        `translate(100 ${footY - hop}) skewX(${lean.toFixed(2)}) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(-100 ${-footY})`,
      )
      const sh = q<SVGEllipseElement>('.m-shadow')
      if (sh) {
        sh.setAttribute('rx', String(66 * sx * (1 - hop / 60)))
        sh.setAttribute('opacity', String(0.2 * (1 - hop / 40)))
      }

      // head turns: face slides further than the body = fake 3D
      const tilt3d = track || bounce ? 1 : 0
      q<SVGGElement>('.m-face')?.setAttribute(
        'transform',
        `translate(${(s.lx * 11 * tilt3d).toFixed(2)} ${(s.ly * 7 * tilt3d).toFixed(2)})`,
      )
      q<SVGGElement>('.m-gloss')?.setAttribute('transform', `translate(${(-s.lx * 9).toFixed(2)} ${(-s.ly * 6).toFixed(2)})`)
      q<SVGGElement>('.m-sprout')?.setAttribute(
        'transform',
        `rotate(${(-s.lx * 14 + (bounce && !reduced ? Math.sin(now / 900) * 4 : 0) - s.sqv * 2).toFixed(2)} 100 ${shape === 'bun' ? 76 : 24})`,
      )

      // --- pupils: each eye aims on its own (so they cross when you get close)
      const near = target ? Math.hypot(target.x - fcx, target.y - fcy) / r.width : 9
      const dil = track && target ? 1 + Math.max(0, 0.6 - near) * 0.45 : 1
      for (const p of qa<SVGGElement>('.m-pupil')) {
        const ex = Number(p.dataset.x || 0)
        let px = s.lx
        let py = s.ly
        if (track && target && !L.gaze) {
          const ecx = fcx + (ex * face.s + s.lx * 11) * unit
          const vx = target.x - ecx
          const vy = target.y - fcy
          const d = Math.hypot(vx, vy) || 1
          const k = Math.min(1, d / (r.width * 0.9))
          px = (vx / d) * k
          py = (vy / d) * k
        }
        const lim = Number(p.dataset.lim || 6)
        p.setAttribute('transform', `translate(${(px * lim).toFixed(2)} ${(py * lim * 0.85).toFixed(2)}) translate(${ex} 0) scale(${dil.toFixed(3)}) translate(${-ex} 0)`)
      }

      // --- blinking eyelids
      if (blink && now > s.blinkAt) {
        s.blinkT = now
        s.blinkAt = now + (Math.random() < 0.18 ? 280 : 2200 + Math.random() * 3800)
      }
      const bt = s.blinkT > 0 ? (now - s.blinkT) / 170 : 9
      const blinkV = bt < 1 ? 1 - Math.abs(bt * 2 - 1) : 0
      for (const lid of qa<SVGGElement>('.m-lid')) {
        const base = Number(lid.dataset.base || 0) + Math.max(0, s.ly) * 0.12
        const v = Math.max(base, blinkV)
        const er = Number(lid.dataset.r || 17)
        const ex = Number(lid.dataset.x || 0)
        lid.setAttribute('transform', `translate(${ex} ${-er}) scale(1 ${v.toFixed(3)}) translate(${-ex} ${er})`)
      }

      // --- talking mouth
      const mouth = q<SVGEllipseElement>('.m-talk')
      if (mouth) {
        const open = L.talking ? Math.abs(Math.sin(now / 95) * 0.6 + Math.sin(now / 37) * 0.4) : 0.12
        s.mouth += (open - s.mouth) * 0.5
        mouth.setAttribute('ry', (2.5 + s.mouth * 11).toFixed(2))
        mouth.setAttribute('rx', (9 + s.mouth * 3).toFixed(2))
      }

      // --- arms: idle sway, cheer when excited, wave after a tap
      const wl = q<SVGGElement>('.m-arm-l')
      const wr = q<SVGGElement>('.m-arm-r')
      if (wl && wr) {
        const ex2 = EXCITED.includes(L.mood)
        const sway = bounce && !reduced ? Math.sin(now / 700) * 4 : 0
        const rest = ex2 ? 34 + Math.sin(now / 160) * 10 : -26
        let ra = ex2 ? -rest : 26
        const wt = (now - L.wave) / 1000
        if (wt < 1.3) ra = -62 + Math.sin(wt * 20) * 26
        wl.setAttribute('transform', `translate(${100 - arm.dx} ${arm.y}) rotate(${(ex2 ? rest : -26) + sway - s.lx * 8})`)
        wr.setAttribute('transform', `translate(${100 + arm.dx} ${arm.y}) rotate(${ra - sway - s.lx * 8})`)
      }

      if (visible) raf = requestAnimationFrame(frame)
    }

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (visible && !raf) {
        last = performance.now()
        raf = requestAnimationFrame(frame)
      }
    })
    io.observe(svg)
    return () => {
      io.disconnect()
      if (raf) cancelAnimationFrame(raf)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track, bounce, blink, nap, shape])

  /* ---------------- touch: tap = boing, rub = love ---------------- */
  const pet = useRef<{ x: number; y: number; dist: number; ticks: number; t: number } | null>(null)
  const interactive = track || onTap !== undefined
  const popId = useRef(0)

  const burst = (kind: Pop['kind'], n: number) => {
    const fresh: Pop[] = Array.from({ length: n }, () => ({
      id: ++popId.current,
      kind,
      x: 60 + Math.random() * 80,
      dx: (Math.random() * 2 - 1) * 40,
      r: (Math.random() * 2 - 1) * 30,
    }))
    setPops((p) => [...p, ...fresh].slice(-14))
    window.setTimeout(() => setPops((p) => p.filter((x) => !fresh.includes(x))), 1300)
  }

  const handleTap = () => {
    live.current.kick = -5.5
    live.current.wave = performance.now()
    tap('medium')
    const fun: MascotMood[] = ['happy', 'love', 'surprised', 'star', 'wink']
    const next = fun[Math.floor(Math.random() * fun.length)]
    setTapMood(next)
    burst(next === 'love' ? 'heart' : next === 'star' ? 'star' : 'note', 4)
    window.setTimeout(() => setTapMood(null), 1500)
    onTap?.()
  }

  const onDown = (e: RPointerEvent) => {
    if (!interactive) return
    pet.current = { x: e.clientX, y: e.clientY, dist: 0, ticks: 0, t: performance.now() }
  }
  const onMoveP = (e: RPointerEvent) => {
    const p = pet.current
    if (!p) return
    p.dist += Math.hypot(e.clientX - p.x, e.clientY - p.y)
    p.x = e.clientX
    p.y = e.clientY
    const w = svgRef.current?.getBoundingClientRect().width || 100
    const ticks = Math.floor(p.dist / (w * 0.35))
    if (ticks > p.ticks) {
      p.ticks = ticks
      if (ticks >= 2) {
        setTapMood('love')
        live.current.kick = -1.6
        tap('light')
        if (ticks % 2 === 0) burst('heart', 1)
      }
    }
  }
  const onUp = () => {
    const p = pet.current
    pet.current = null
    if (!p) return
    if (p.dist < 12 && performance.now() - p.t < 600) handleTap()
    else if (p.ticks >= 2) window.setTimeout(() => setTapMood(null), 1200)
  }

  /* ---------------- colours ---------------- */
  const top = flat ? color : shade(color, 0.1)
  const bottom = flat ? color : shade(color, -0.16)
  const dark = flat ? '#3a2a20' : shade(color, -0.32)
  const lidCol = flat ? color : shade(color, -0.04)
  const cheek = 'rgba(255,110,160,0.55)'

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 200 210"
      width={size}
      height={typeof size === 'number' ? size * 1.05 : undefined}
      className={`mascot ${interactive ? 'm-touch' : ''} ${className}`}
      style={style}
      onPointerDown={onDown}
      onPointerMove={onMoveP}
      onPointerUp={onUp}
      onPointerCancel={() => (pet.current = null)}
      role="img"
      aria-label={title || 'Lumi'}
    >
      <defs>
        <linearGradient id={`base${id}`} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor={top} />
          <stop offset="1" stopColor={bottom} />
        </linearGradient>
        <radialGradient id={`ao${id}`} cx="72%" cy="88%" r="75%">
          <stop offset="0" stopColor={dark} stopOpacity="0.75" />
          <stop offset="0.55" stopColor={dark} stopOpacity="0.18" />
          <stop offset="1" stopColor={dark} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`spec${id}`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#fff" stopOpacity="0.7" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`bounce${id}`} cx="50%" cy="100%" r="60%">
          <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`eye${id}`} cx="42%" cy="62%" r="70%">
          <stop offset="0.55" stopColor="#fff" />
          <stop offset="1" stopColor={flat ? '#fff' : '#dcdce8'} />
        </radialGradient>
        <radialGradient id={`iris${id}`} cx="50%" cy="75%" r="70%">
          <stop offset="0" stopColor={flat ? '#221d1a' : '#3b3552'} />
          <stop offset="0.7" stopColor={flat ? '#221d1a' : '#141414'} />
        </radialGradient>
        <clipPath id={`clip${id}`}>
          <path d={BODY[shape]} />
        </clipPath>
        <filter id={`soft${id}`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        <filter id={`rim${id}`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
      </defs>

      {shadow && <ellipse className="m-shadow" cx="100" cy={footY + 6} rx="66" ry="8" fill="#000" opacity="0.2" filter={`url(#soft${id})`} />}

      <g className="m-root">
        {arms && (
          <>
            <Arm cls="m-arm-l" side={-1} x={100 - arm.dx} y={arm.y} color={color} dark={flat ? color : bottom} flat={flat} />
            <Arm cls="m-arm-r" side={1} x={100 + arm.dx} y={arm.y} color={color} dark={flat ? color : bottom} flat={flat} />
          </>
        )}

        {shape === 'bun' && (
          <g className="m-sprout">
            <path d="M100 80C92 50 70 38 56 46C66 60 82 72 100 80Z" fill={top} />
            <path d="M100 80C108 48 130 32 146 40C136 58 120 72 100 80Z" fill={top} />
            <path d="M100 80C108 48 130 32 146 40" fill="none" stroke={dark} strokeOpacity="0.25" strokeWidth="2" />
          </g>
        )}
        {shape === 'drop' && (
          <g className="m-sprout">
            <circle cx="100" cy="12" r="5" fill={top} />
          </g>
        )}

        {/* clay body */}
        <path d={BODY[shape]} fill={flat ? color : `url(#base${id})`} />
        {flat ? (
          <g clipPath={`url(#clip${id})`}>
            <path d={BODY[shape]} fill={dark} opacity="0.14" transform="translate(14 12)" />
            <path d={BODY[shape]} fill={color} transform="translate(-4 -4)" />
          </g>
        ) : (
        <g clipPath={`url(#clip${id})`}>
          <rect x="0" y="0" width="200" height="210" fill={`url(#ao${id})`} />
          <rect x="0" y="120" width="200" height="90" fill={`url(#bounce${id})`} />
          {/* rim light along the top-left edge */}
          <path d={BODY[shape]} fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="7" filter={`url(#rim${id})`} transform="translate(3 4)" />
          <path d={BODY[shape]} fill="none" stroke={dark} strokeOpacity="0.35" strokeWidth="10" filter={`url(#rim${id})`} transform="translate(-4 -5)" />
          <g className="m-gloss">
            <ellipse cx="66" cy={face.y - 52} rx="46" ry="30" fill={`url(#spec${id})`} transform={`rotate(-28 66 ${face.y - 52})`} />
            <ellipse cx="54" cy={face.y - 56} rx="9" ry="5.5" fill="#fff" opacity="0.75" transform={`rotate(-30 54 ${face.y - 56})`} />
          </g>
        </g>
        )}

        {headband && (
          <g>
            <path d="M24 82 Q100 66 176 82 L178 100 Q100 84 22 100Z" fill="#fff" />
            <path d="M23 90 Q100 75 177 90 L177.6 95 Q100 80 22.5 95Z" fill="#F05A28" />
          </g>
        )}

        <g className="m-face">
          <g transform={`translate(${face.x} ${face.y}) scale(${face.s})`}>
            <Face mood={m} cheek={cheek} id={id} lidCol={lidCol} talking={talking} />
          </g>
        </g>

        {m === 'sweat' && (
          <g className="m-sweat">
            <path d="M160 40C166 52 172 58 172 66A12 12 0 0 1 148 66C148 58 154 52 160 40Z" fill="#3D7BFF" />
            <path d="M176 76C179 82 182 85 182 89A6 6 0 0 1 170 89C170 85 173 82 176 76Z" fill="#3D7BFF" />
          </g>
        )}
        {m === 'sleepy' && (
          <g className="m-zzz" fill="#141414" fontFamily="Bricolage Grotesque Variable, sans-serif" fontWeight="800">
            <text x="150" y="44" fontSize="22">z</text>
            <text x="166" y="26" fontSize="16">z</text>
          </g>
        )}
        {m === 'love' && (
          <g className="m-hearts" fill="#FF5DB1">
            <path d="M162 34c-4-8-16-6-15 3 1 6 9 10 15 15 6-5 14-9 15-15 1-9-11-11-15-3z" />
            <path d="M40 46c-3-5-11-4-10 2 1 4 6 7 10 10 4-3 9-6 10-10 1-6-7-7-10-2z" />
          </g>
        )}
        {m === 'star' && (
          <g className="m-sparkle" fill="#FFD93B" stroke="#141414" strokeWidth="2.5" strokeLinejoin="round">
            <path d="M170 30l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" />
            <path d="M30 50l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" />
          </g>
        )}
        {m === 'think' && (
          <g fill="#fff" stroke="#141414" strokeWidth="2.5">
            <circle cx="160" cy="48" r="5" />
            <circle cx="172" cy="30" r="8" />
          </g>
        )}
        {m === 'dizzy' && (
          <g className="m-orbit">
            {[0, 120, 240].map((a) => (
              <path key={a} transform={`rotate(${a} 100 30)`} d="M100 6l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#FFD93B" stroke="#141414" strokeWidth="2" />
            ))}
          </g>
        )}
      </g>

      {pops.map((p) => (
        <g key={p.id} className="m-pop" style={{ ['--dx' as string]: `${p.dx}px`, ['--r' as string]: `${p.r}deg` }}>
          <g transform={`translate(${p.x} 70)`}>
            {p.kind === 'heart' && <path d="M0 6c-6-5-13-8-13-14 0-4 4-7 8-5 2 1 4 3 5 4 1-1 3-3 5-4 4-2 8 1 8 5 0 6-7 9-13 14z" fill="#FF5DB1" stroke="#141414" strokeWidth="2" />}
            {p.kind === 'star' && <path d="M0-12l3.6 7.6 8.4 1.2-6 5.9 1.4 8.3L0 7l-7.4 4 1.4-8.3-6-5.9 8.4-1.2z" fill="#FFD93B" stroke="#141414" strokeWidth="2" strokeLinejoin="round" />}
            {p.kind === 'note' && (
              <g fill="#141414">
                <path d="M2-14v16a5 5 0 1 1-3-4.6V-14h10v5z" />
              </g>
            )}
          </g>
        </g>
      ))}
    </svg>
  )
}

function Arm({ cls, side, x, y, color, dark, flat }: { cls: string; side: 1 | -1; x: number; y: number; color: string; dark: string; flat?: boolean }) {
  return (
    <g className={cls} transform={`translate(${x} ${y}) rotate(${side * 26})`}>
      <ellipse cx={side * 12} cy="0" rx="17" ry="11" fill={dark} />
      <ellipse cx={side * 11} cy="-2" rx="15" ry="8.5" fill={color} />
      {!flat && <ellipse cx={side * 15} cy="-4" rx="5" ry="2.6" fill="#fff" opacity="0.4" />}
    </g>
  )
}

function Face({ mood, cheek, id, lidCol, talking }: { mood: MascotMood; cheek: string; id: string; lidCol: string; talking: boolean }) {
  const ink = '#141414'
  const eyeX = 30
  const base = LID[mood] ?? 0.1

  /** a real eye: white, glossy iris that follows, eyelid that blinks */
  const eye = (x: number, r = 17, pr = 9.5, lidBase = base) => (
    <g>
      <clipPath id={`e${id}${x}`}>
        <circle cx={x} cy={0} r={r} />
      </clipPath>
      <circle cx={x} cy={0} r={r} fill={`url(#eye${id})`} />
      <g clipPath={`url(#e${id}${x})`}>
        <g className="m-pupil" data-x={x} data-lim={Math.max(3, r - pr - 1.5)}>
          <circle cx={x} cy={0} r={pr} fill={`url(#iris${id})`} />
          <circle cx={x - pr * 0.36} cy={-pr * 0.38} r={pr * 0.32} fill="#fff" />
          <circle cx={x + pr * 0.38} cy={pr * 0.4} r={pr * 0.13} fill="#fff" opacity="0.85" />
        </g>
        <g className="m-lid" data-base={lidBase} data-r={r} data-x={x} transform={`translate(${x} ${-r}) scale(1 ${lidBase}) translate(${-x} ${r})`}>
          <rect x={x - r - 1} y={-r - 1} width={r * 2 + 2} height={r * 2 + 2} fill={lidCol} />
          <rect x={x - r - 1} y={r - 1.5} width={r * 2 + 2} height="2.5" fill={ink} opacity="0.55" />
        </g>
      </g>
      <circle cx={x} cy={0} r={r} fill="none" stroke={ink} strokeOpacity="0.1" strokeWidth="2" />
    </g>
  )
  const talkMouth = <ellipse className="m-talk" cx="0" cy="26" rx="9" ry="3" fill={ink} />

  let eyes: React.ReactNode
  let mouth: React.ReactNode = null
  let brows: React.ReactNode = null
  let cheeks = false

  switch (mood) {
    case 'happy':
      eyes = [-eyeX, eyeX].map((x) => (
        <g key={x}>
          <path d={`M${x - 19} 6A19 19 0 0 1 ${x + 19} 6Z`} fill="#fff" />
          <path d={`M${x - 9} 6A9 9 0 0 1 ${x + 9} 6Z`} fill={ink} />
          <circle cx={x - 3} cy="1" r="2.4" fill="#fff" />
        </g>
      ))
      mouth = talking ? (
        talkMouth
      ) : (
        <g>
          <path d="M-22 22H22A22 22 0 0 1 -22 22Z" fill={ink} />
          <path d="M-12 36A14 8 0 0 1 12 36A22 22 0 0 1 -12 36Z" fill="#FF6B8A" />
          <rect x="-9" y="22" width="7" height="8" rx="2" fill="#fff" />
          <rect x="2" y="22" width="7" height="8" rx="2" fill="#fff" />
        </g>
      )
      cheeks = true
      break
    case 'love':
      eyes = [-eyeX, eyeX].map((x) => (
        <path key={x} className="m-beat" d={`M${x} 10c-7-6-15-10-15-17 0-5 5-8 9-6 3 1 5 3 6 5 1-2 3-4 6-5 4-2 9 1 9 6 0 7-8 11-15 17z`} fill="#FF3D8B" stroke={ink} strokeWidth="2.5" />
      ))
      mouth = talking ? talkMouth : <path d="M-16 22Q0 38 16 22" fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" />
      cheeks = true
      break
    case 'star':
      eyes = [-eyeX, eyeX].map((x) => (
        <path key={x} className="m-twinkle" d={`M${x} -15l4.5 9.5 10.5 1.5-7.5 7.3 1.8 10.4L${x} 8.8l-9.3 4.9 1.8-10.4-7.5-7.3 10.5-1.5z`} fill="#FFD93B" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
      ))
      mouth = talking ? (
        talkMouth
      ) : (
        <g>
          <path d="M-20 18H20A20 20 0 0 1 -20 18Z" fill={ink} />
          <path d="M-10 31A12 7 0 0 1 10 31A20 20 0 0 1 -10 31Z" fill="#FF6B8A" />
        </g>
      )
      cheeks = true
      break
    case 'sleepy':
      eyes = (
        <g fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round">
          <path d={`M${-eyeX - 13} 2Q${-eyeX} 12 ${-eyeX + 13} 2`} />
          <path d={`M${eyeX - 13} 2Q${eyeX} 12 ${eyeX + 13} 2`} />
        </g>
      )
      mouth = <ellipse className="m-snore" cx="0" cy="26" rx="6" ry="7" fill={ink} />
      cheeks = true
      break
    case 'wink':
      eyes = (
        <g>
          {eye(-eyeX, 17, 9.5, 0)}
          <path d={`M${eyeX - 13} 2Q${eyeX} -10 ${eyeX + 13} 2`} fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" />
        </g>
      )
      mouth = talking ? talkMouth : <path d="M-16 20Q0 36 16 20" fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" />
      cheeks = true
      break
    case 'focus':
      // almond eyes (Growth style), determined brows
      eyes = (
        <g>
          {[-eyeX - 4, eyeX + 4].map((x) => (
            <g key={x}>
              <clipPath id={`e${id}${x}`}>
                <path d={`M${x - 24} 0Q${x} -18 ${x + 24} 0Q${x} 14 ${x - 24} 0Z`} />
              </clipPath>
              <path d={`M${x - 24} 0Q${x} -18 ${x + 24} 0Q${x} 14 ${x - 24} 0Z`} fill="#fff" />
              <g clipPath={`url(#e${id}${x})`}>
                <g className="m-pupil" data-x={x} data-lim="11">
                  <circle cx={x} cy="-1" r="8.5" fill={`url(#iris${id})`} />
                  <circle cx={x - 3} cy="-4" r="2.6" fill="#fff" />
                </g>
                <g className="m-lid" data-base="0.12" data-r="12" data-x={x} transform={`translate(${x} -12) scale(1 0.12) translate(${-x} 12)`}>
                  <rect x={x - 26} y="-13" width="52" height="26" fill={lidCol} />
                </g>
              </g>
            </g>
          ))}
        </g>
      )
      brows = (
        <g stroke={ink} strokeWidth="5" strokeLinecap="round">
          <path d={`M${-eyeX - 18} -22L${-eyeX + 12} -17`} />
          <path d={`M${eyeX + 18} -22L${eyeX - 12} -17`} />
        </g>
      )
      break
    case 'surprised':
      eyes = [-eyeX, eyeX].map((x) => <g key={x}>{eye(x, 20, 7)}</g>)
      brows = (
        <g fill="none" stroke={ink} strokeWidth="4.5" strokeLinecap="round">
          <path d={`M${-eyeX - 12} -32Q${-eyeX} -38 ${-eyeX + 12} -32`} />
          <path d={`M${eyeX - 12} -32Q${eyeX} -38 ${eyeX + 12} -32`} />
        </g>
      )
      mouth = <ellipse cx="0" cy="31" rx="8" ry="10" fill={ink} />
      break
    case 'sweat':
      eyes = [-eyeX, eyeX].map((x) => <g key={x}>{eye(x, 19, 11)}</g>)
      brows = (
        <g stroke={ink} strokeWidth="4.5" strokeLinecap="round">
          <path d={`M${-eyeX - 12} -26L${-eyeX + 12} -32`} />
          <path d={`M${eyeX + 12} -26L${eyeX - 12} -32`} />
        </g>
      )
      mouth = talking ? talkMouth : <path d="M-14 30Q-7 24 0 30T14 30" fill="none" stroke={ink} strokeWidth="4.5" strokeLinecap="round" />
      break
    case 'sad':
      eyes = [-eyeX, eyeX].map((x) => <g key={x}>{eye(x, 16, 9)}</g>)
      brows = (
        <g stroke={ink} strokeWidth="4.5" strokeLinecap="round">
          <path d={`M${-eyeX - 14} -20L${-eyeX + 10} -28`} />
          <path d={`M${eyeX + 14} -20L${eyeX - 10} -28`} />
        </g>
      )
      mouth = talking ? talkMouth : <path d="M-12 32Q0 22 12 32" fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" />
      break
    case 'think':
      eyes = [-eyeX, eyeX].map((x) => <g key={x}>{eye(x, 16, 9)}</g>)
      brows = (
        <g fill="none" stroke={ink} strokeWidth="4.5" strokeLinecap="round">
          <path d={`M${-eyeX - 11} -24L${-eyeX + 11} -24`} />
          <path d={`M${eyeX - 11} -27Q${eyeX} -34 ${eyeX + 11} -28`} />
        </g>
      )
      mouth = talking ? talkMouth : <path d="M-10 26Q4 20 14 28" fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" />
      break
    case 'dizzy':
      eyes = [-eyeX, eyeX].map((x) => (
        <g key={x} className="m-spin">
          <circle cx={x} cy="0" r="17" fill="#fff" />
          <path d={`M${x} 0m-2 0a2 2 0 1 1 4 0a5 5 0 1 1 -9 0a8 8 0 1 1 15 0a11 11 0 1 1 -20 0`} fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />
        </g>
      ))
      mouth = <path d="M-14 28Q-7 22 0 28T14 28" fill="none" stroke={ink} strokeWidth="4.5" strokeLinecap="round" />
      break
    default:
      eyes = [-eyeX, eyeX].map((x) => <g key={x}>{eye(x)}</g>)
      mouth = talking ? talkMouth : <path d="M-12 22Q0 32 12 22" fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" />
      cheeks = true
  }

  return (
    <g>
      {cheeks && (
        <g fill={cheek}>
          <ellipse cx={-eyeX - 21} cy="20" rx="10" ry="6" />
          <ellipse cx={eyeX + 21} cy="20" rx="10" ry="6" />
        </g>
      )}
      {brows}
      {eyes}
      {mouth}
    </g>
  )
}

/** Deterministic shape for a string (book id, etc.) */
export function shapeFor(s: string): MascotShape {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0
  return SHAPES[h % SHAPES.length]
}
