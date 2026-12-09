import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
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

export const SHAPES: MascotShape[] = ['blob', 'cloud', 'mountain', 'bun', 'drop']

/* ------------------------------------------------------------------ */
/* Shared "where is the finger/mouse" store – one listener for all      */
/* ------------------------------------------------------------------ */
type Look = { x: number; y: number; t: number; tilt?: { x: number; y: number } }
const look: Look = { x: innerWidth / 2, y: innerHeight / 3, t: 0 }
const lookers = new Set<() => void>()
let raf = 0
function notify() {
  if (raf) return
  raf = requestAnimationFrame(() => {
    raf = 0
    lookers.forEach((f) => f())
  })
}
if (typeof window !== 'undefined') {
  const onMove = (e: PointerEvent) => {
    look.x = e.clientX
    look.y = e.clientY
    look.t = performance.now()
    notify()
  }
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('pointerdown', onMove, { passive: true })
  window.addEventListener(
    'deviceorientation',
    (e) => {
      if (e.gamma == null || e.beta == null) return
      look.tilt = { x: Math.max(-1, Math.min(1, e.gamma / 30)), y: Math.max(-1, Math.min(1, (e.beta - 45) / 30)) }
      notify()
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
  blob: { x: 100, y: 104, s: 1 },
  cloud: { x: 100, y: 112, s: 1.05 },
  mountain: { x: 100, y: 112, s: 1 },
  bun: { x: 100, y: 138, s: 0.9 },
  drop: { x: 100, y: 132, s: 0.95 },
}

interface Props {
  shape?: MascotShape
  color?: string
  mood?: MascotMood
  size?: number | string
  track?: boolean
  blink?: boolean
  shadow?: boolean
  headband?: boolean
  bounce?: boolean
  className?: string
  style?: CSSProperties
  onTap?: () => void
  title?: string
}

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
  className = '',
  style,
  onTap,
  title,
}: Props) {
  const id = useId().replace(/:/g, '')
  const svgRef = useRef<SVGSVGElement>(null)
  const pupils = useRef<SVGGElement>(null)
  const [blinking, setBlinking] = useState(false)
  const [boing, setBoing] = useState(0)
  const [tapMood, setTapMood] = useState<MascotMood | null>(null)
  const face = FACE[shape]
  const m = tapMood || mood

  // eyes follow the pointer / device tilt
  useEffect(() => {
    if (!track) return
    let idleTarget = { x: 0, y: 0 }
    let idleTimer = 0
    const update = () => {
      const svg = svgRef.current
      const p = pupils.current
      if (!svg) return
      const r = svg.getBoundingClientRect()
      if (r.bottom < 0 || r.top > innerHeight) return
      const cx = r.left + r.width / 2
      const cy = r.top + r.height * (face.y / 200)
      let dx: number
      let dy: number
      const fresh = performance.now() - look.t < 4000
      if (fresh) {
        const vx = look.x - cx
        const vy = look.y - cy
        const d = Math.hypot(vx, vy) || 1
        const k = Math.min(1, d / (r.width * 1.2))
        dx = (vx / d) * k
        dy = (vy / d) * k
      } else if (look.tilt) {
        dx = look.tilt.x
        dy = look.tilt.y
      } else {
        dx = idleTarget.x
        dy = idleTarget.y
      }
      const wraps = svg.querySelectorAll<SVGGElement>('.m-pupil-wrap')
      if (wraps.length) wraps.forEach((w) => (w.style.transform = `translate(${dx * 7}px, ${dy * 6}px)`))
      else if (p) p.style.transform = `translate(${dx * 3}px, ${dy * 2.5}px)`
    }
    const wander = () => {
      idleTarget = Math.random() < 0.35 ? { x: 0, y: 0 } : { x: Math.random() * 2 - 1, y: Math.random() * 1.4 - 0.5 }
      update()
      idleTimer = window.setTimeout(wander, 1200 + Math.random() * 2600)
    }
    wander()
    lookers.add(update)
    update()
    return () => {
      lookers.delete(update)
      clearTimeout(idleTimer)
    }
  }, [track, face.y])

  // random blinking
  useEffect(() => {
    if (!blink || m === 'sleepy' || m === 'happy' || m === 'love' || m === 'star') return
    let t = 0
    const loop = () => {
      t = window.setTimeout(
        () => {
          setBlinking(true)
          window.setTimeout(() => setBlinking(false), 140)
          if (Math.random() < 0.2) window.setTimeout(() => {
            setBlinking(true)
            window.setTimeout(() => setBlinking(false), 120)
          }, 260)
          loop()
        },
        2200 + Math.random() * 3800,
      )
    }
    loop()
    return () => clearTimeout(t)
  }, [blink, m])

  const handleTap = () => {
    setBoing((b) => b + 1)
    tap('medium')
    const fun: MascotMood[] = ['happy', 'love', 'surprised', 'star', 'wink']
    setTapMood(fun[Math.floor(Math.random() * fun.length)])
    window.setTimeout(() => setTapMood(null), 1400)
    onTap?.()
  }

  const dark = shade(color, -0.28)
  const cheek = 'rgba(255,120,170,0.55)'

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 200 210"
      width={size}
      height={typeof size === 'number' ? size * 1.05 : undefined}
      className={`mascot ${bounce ? 'm-breathe' : ''} ${className}`}
      style={style}
      onClick={onTap !== undefined || track ? handleTap : undefined}
      role="img"
      aria-label={title || 'Lumi'}
    >
      <defs>
        <radialGradient id={`hl${id}`} cx="32%" cy="22%" r="55%">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.12" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`sh${id}`} cx="40%" cy="30%" r="80%">
          <stop offset="0.55" stopColor={dark} stopOpacity="0" />
          <stop offset="1" stopColor={dark} stopOpacity="0.85" />
        </radialGradient>
        <radialGradient id={`eye${id}`} cx="40%" cy="35%" r="70%">
          <stop offset="0.6" stopColor="#fff" />
          <stop offset="1" stopColor="#e6e6ee" />
        </radialGradient>
        <filter id={`blur${id}`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
      </defs>
      {shadow && <ellipse cx="100" cy="200" rx="70" ry="8" fill="#000" opacity="0.18" filter={`url(#blur${id})`} />}
      <g className="m-body" key={boing} style={{ animation: boing ? 'boing .7s cubic-bezier(.3,1.6,.5,1)' : undefined }}>
        {shape === 'bun' && (
          <path
            d="M100 78C92 48 70 36 56 44C66 58 82 70 100 78ZM100 78C108 46 130 30 146 38C136 56 120 70 100 78Z"
            fill={color}
            stroke={dark}
            strokeOpacity="0.15"
          />
        )}
        <path d={BODY[shape]} fill={color} />
        <path d={BODY[shape]} fill={`url(#sh${id})`} />
        <path d={BODY[shape]} fill={`url(#hl${id})`} />
        {headband && (
          <g>
            <path d="M24 82 Q100 66 176 82 L178 100 Q100 84 22 100Z" fill="#fff" />
            <path d="M23 90 Q100 75 177 90 L177.6 95 Q100 80 22.5 95Z" fill="#F05A28" />
          </g>
        )}
        <g transform={`translate(${face.x} ${face.y}) scale(${face.s})`}>
          <Face mood={m} blinking={blinking} pupilsRef={pupils} cheek={cheek} id={id} />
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
      </g>
    </svg>
  )
}

function Face({
  mood,
  blinking,
  pupilsRef,
  cheek,
}: {
  mood: MascotMood
  blinking: boolean
  pupilsRef: React.RefObject<SVGGElement | null>
  cheek: string
  id: string
}) {
  const ink = '#141414'
  const eyeX = 30
  const lid = blinking ? 'scale(1 0.08)' : undefined
  const eye = (x: number, r = 17, pr = 9.5) => (
    <g style={{ transform: lid, transformBox: 'fill-box', transformOrigin: 'center', transition: 'transform .08s' }}>
      <circle cx={x} cy={0} r={r} fill="#fff" />
      <circle cx={x} cy={0} r={r} fill="none" stroke={ink} strokeOpacity="0.08" strokeWidth="2" />
      <g className="m-pupil-wrap">
        <circle cx={x} cy={0} r={pr} fill={ink} />
        <circle cx={x - pr * 0.35} cy={-pr * 0.4} r={pr * 0.3} fill="#fff" />
      </g>
    </g>
  )

  let eyes: React.ReactNode
  let mouth: React.ReactNode = null
  let cheeks = false

  switch (mood) {
    case 'happy':
      // smiling half-moon eyes (Suntera style)
      eyes = (
        <g ref={pupilsRef}>
          {[-eyeX, eyeX].map((x) => (
            <g key={x}>
              <path d={`M${x - 19} 6A19 19 0 0 1 ${x + 19} 6Z`} fill="#fff" />
              <path d={`M${x - 9} 6A9 9 0 0 1 ${x + 9} 6Z`} fill={ink} />
            </g>
          ))}
        </g>
      )
      mouth = (
        <g>
          <path d="M-22 22H22A22 22 0 0 1 -22 22Z" fill={ink} />
          <rect x="-9" y="22" width="7" height="8" rx="2" fill="#fff" />
          <rect x="2" y="22" width="7" height="8" rx="2" fill="#fff" />
        </g>
      )
      cheeks = true
      break
    case 'love':
      eyes = (
        <g ref={pupilsRef}>
          {[-eyeX, eyeX].map((x) => (
            <path key={x} d={`M${x} 10c-7-6-15-10-15-17 0-5 5-8 9-6 3 1 5 3 6 5 1-2 3-4 6-5 4-2 9 1 9 6 0 7-8 11-15 17z`} fill="#FF3D8B" stroke={ink} strokeWidth="2.5" />
          ))}
        </g>
      )
      mouth = <path d="M-16 22Q0 38 16 22" fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" />
      cheeks = true
      break
    case 'star':
      eyes = (
        <g ref={pupilsRef}>
          {[-eyeX, eyeX].map((x) => (
            <path key={x} d={`M${x} -15l4.5 9.5 10.5 1.5-7.5 7.3 1.8 10.4L${x} 8.8l-9.3 4.9 1.8-10.4-7.5-7.3 10.5-1.5z`} fill="#FFD93B" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
          ))}
        </g>
      )
      mouth = <path d="M-20 18H20A20 20 0 0 1 -20 18Z" fill={ink} />
      cheeks = true
      break
    case 'sleepy':
      eyes = (
        <g ref={pupilsRef} fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round">
          <path d={`M${-eyeX - 13} 2Q${-eyeX} 12 ${-eyeX + 13} 2`} />
          <path d={`M${eyeX - 13} 2Q${eyeX} 12 ${eyeX + 13} 2`} />
        </g>
      )
      mouth = <ellipse cx="0" cy="26" rx="6" ry="7" fill={ink} />
      cheeks = true
      break
    case 'wink':
      eyes = (
        <g>
          <g ref={pupilsRef}>{eye(-eyeX)}</g>
          <path d={`M${eyeX - 13} 2Q${eyeX} -10 ${eyeX + 13} 2`} fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" />
        </g>
      )
      mouth = <path d="M-16 20Q0 36 16 20" fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" />
      cheeks = true
      break
    case 'focus':
      // almond eyes looking sideways (Growth style)
      eyes = (
        <g>
          {[-eyeX - 4, eyeX + 4].map((x) => (
            <g key={x} style={{ transform: lid, transformBox: 'fill-box', transformOrigin: 'center' }}>
              <path d={`M${x - 24} 0Q${x} -18 ${x + 24} 0Q${x} 14 ${x - 24} 0Z`} fill="#fff" />
            </g>
          ))}
          <g ref={pupilsRef} className="m-pupil-wrap">
            {[-eyeX - 4, eyeX + 4].map((x) => (
              <ellipse key={x} cx={x} cy="-1" rx="8" ry="8.5" fill={ink} style={{ transform: lid, transformBox: 'fill-box', transformOrigin: 'center' }} />
            ))}
          </g>
        </g>
      )
      break
    case 'surprised':
      eyes = <g ref={pupilsRef}>{[-eyeX, eyeX].map((x) => <g key={x}>{eye(x, 20, 7)}</g>)}</g>
      mouth = <ellipse cx="0" cy="30" rx="8" ry="10" fill={ink} />
      break
    case 'sweat':
      eyes = <g ref={pupilsRef}>{[-eyeX, eyeX].map((x) => <g key={x}>{eye(x, 19, 11)}</g>)}</g>
      mouth = <rect x="-12" y="26" width="24" height="9" rx="4.5" fill={ink} />
      break
    case 'sad':
      eyes = (
        <g>
          <g ref={pupilsRef}>{[-eyeX, eyeX].map((x) => <g key={x}>{eye(x, 16, 9)}</g>)}</g>
          <path d={`M${-eyeX - 16} -22L${-eyeX + 12} -14M${eyeX + 16} -22L${eyeX - 12} -14`} stroke={ink} strokeWidth="4" strokeLinecap="round" />
        </g>
      )
      mouth = <path d="M-12 32Q0 22 12 32" fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" />
      break
    case 'think':
      eyes = <g ref={pupilsRef}>{[-eyeX, eyeX].map((x) => <g key={x}>{eye(x, 16, 9)}</g>)}</g>
      mouth = <path d="M-10 26Q4 20 14 28" fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" />
      break
    default:
      eyes = <g ref={pupilsRef}>{[-eyeX, eyeX].map((x) => <g key={x}>{eye(x)}</g>)}</g>
      mouth = <path d="M-12 22Q0 32 12 22" fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" />
      cheeks = true
  }

  return (
    <g>
      {cheeks && (
        <g fill={cheek}>
          <ellipse cx={-eyeX - 20} cy="20" rx="10" ry="6" />
          <ellipse cx={eyeX + 20} cy="20" rx="10" ry="6" />
        </g>
      )}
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
