import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { tap } from '../lib/native'

/* ------------------------------------------------------------------ */
/* Bottom sheet                                                        */
/* ------------------------------------------------------------------ */
export function Sheet({
  open,
  onClose,
  children,
  title,
  tone = 'light',
  className = '',
  full = false,
}: {
  open: boolean
  onClose: () => void
  children: ReactNode
  title?: ReactNode
  tone?: 'light' | 'dark' | 'reader'
  className?: string
  full?: boolean
}) {
  const [mounted, setMounted] = useState(open)
  const [shown, setShown] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; dy: number } | null>(null)

  useEffect(() => {
    if (open) {
      setMounted(true)
      requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)))
    } else {
      setShown(false)
      const t = setTimeout(() => setMounted(false), 320)
      return () => clearTimeout(t)
    }
  }, [open])

  // Android back button closes the sheet first
  useEffect(() => {
    if (!open) return
    const h = (e: Event) => {
      e.preventDefault()
      onClose()
    }
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('lumi:back', h)
    window.addEventListener('keydown', k)
    return () => {
      window.removeEventListener('lumi:back', h)
      window.removeEventListener('keydown', k)
    }
  }, [open, onClose])

  if (!mounted) return null
  return createPortal(
    <div className={`sheet-root ${shown ? 'shown' : ''} tone-${tone}`}>
      <div className="sheet-backdrop" onClick={onClose} />
      <div
        ref={panel}
        className={`sheet ${full ? 'sheet-full' : ''} ${className}`}
        role="dialog"
        aria-modal="true"
      >
        <div
          className="sheet-grab"
          onPointerDown={(e) => {
            drag.current = { y: e.clientY, dy: 0 }
            ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            if (!drag.current || !panel.current) return
            drag.current.dy = Math.max(0, e.clientY - drag.current.y)
            panel.current.style.transform = `translateY(${drag.current.dy}px)`
            panel.current.style.transition = 'none'
          }}
          onPointerUp={() => {
            if (!panel.current) return
            panel.current.style.transition = ''
            panel.current.style.transform = ''
            if ((drag.current?.dy || 0) > 90) onClose()
            drag.current = null
          }}
        >
          <span />
        </div>
        {title !== undefined && (
          <div className="sheet-head">
            <div className="sheet-title">{title}</div>
            <button className="icon-btn" onClick={onClose} aria-label="Tutup">
              <X size={20} />
            </button>
          </div>
        )}
        <div className="sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

/* ------------------------------------------------------------------ */
export function ProgressRing({ value, size = 64, stroke = 8, color = '#141414', track = 'rgba(0,0,0,.12)', children }: { value: number; size?: number; stroke?: number; color?: string; track?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.max(0, Math.min(1, value)))}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)' }}
        />
      </svg>
      <div className="ring-inner">{children}</div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Tiny Markdown renderer for AI output (bold, italics, bullets, h)    */
/* ------------------------------------------------------------------ */
function inline(s: string, key: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g
  let last = 0
  let m: RegExpExecArray | null
  let i = 0
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index))
    const t = m[0]
    if (t.startsWith('**')) out.push(<strong key={key + i++}>{t.slice(2, -2)}</strong>)
    else if (t.startsWith('`')) out.push(<code key={key + i++}>{t.slice(1, -1)}</code>)
    else out.push(<em key={key + i++}>{t.slice(1, -1)}</em>)
    last = m.index + t.length
  }
  if (last < s.length) out.push(s.slice(last))
  return out
}

export function Md({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  const lines = text.split('\n')
  let list: { ordered: boolean; items: string[] } | null = null
  const flush = (k: number) => {
    if (!list) return
    const items = list.items.map((it, j) => <li key={j}>{inline(it, `${k}-${j}-`)}</li>)
    blocks.push(list.ordered ? <ol key={'l' + k}>{items}</ol> : <ul key={'l' + k}>{items}</ul>)
    list = null
  }
  lines.forEach((raw, k) => {
    const line = raw.trimEnd()
    const li = line.match(/^\s*([-*•]|\d+[.)])\s+(.*)$/)
    if (li) {
      const ordered = /\d/.test(li[1])
      if (!list || list.ordered !== ordered) {
        flush(k)
        list = { ordered, items: [] }
      }
      list.items.push(li[2])
      return
    }
    flush(k)
    const h = line.match(/^#{1,4}\s+(.*)$/)
    if (h) blocks.push(<h4 key={k}>{inline(h[1], k + '-')}</h4>)
    else if (line.trim()) blocks.push(<p key={k}>{inline(line, k + '-')}</p>)
  })
  flush(lines.length)
  return <div className="md">{blocks}</div>
}

/* ------------------------------------------------------------------ */
/* Toasts                                                              */
/* ------------------------------------------------------------------ */
type ToastT = { id: number; text: string; emoji?: string }
const toastSubs = new Set<(t: ToastT[]) => void>()
let toasts: ToastT[] = []
export function toast(text: string, emoji?: string) {
  const t = { id: Date.now() + Math.random(), text, emoji }
  toasts = [...toasts, t]
  toastSubs.forEach((f) => f(toasts))
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id)
    toastSubs.forEach((f) => f(toasts))
  }, 2600)
}
export function Toasts() {
  const [list, setList] = useState<ToastT[]>([])
  useEffect(() => {
    toastSubs.add(setList)
    return () => {
      toastSubs.delete(setList)
    }
  }, [])
  return (
    <div className="toasts">
      {list.map((t) => (
        <div key={t.id} className="toast">
          {t.emoji && <span>{t.emoji}</span>}
          {t.text}
        </div>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ */
export function Chip({ active, onClick, children, color }: { active?: boolean; onClick?: () => void; children: ReactNode; color?: string }) {
  return (
    <button
      className={`chip ${active ? 'active' : ''}`}
      style={active && color ? { background: color } : undefined}
      onClick={() => {
        tap()
        onClick?.()
      }}
    >
      {children}
    </button>
  )
}

export function Confetti({ run }: { run: number }) {
  const [pieces, setPieces] = useState<{ id: number; x: number; c: string; d: number; r: number; s: number }[]>([])
  useEffect(() => {
    if (!run) return
    const colors = ['#F05A28', '#FFD93B', '#22B35E', '#3D7BFF', '#FF5DB1', '#6B4EFF']
    setPieces(
      Array.from({ length: 70 }, (_, i) => ({
        id: run * 1000 + i,
        x: Math.random() * 100,
        c: colors[i % colors.length],
        d: Math.random() * 0.6,
        r: Math.random() * 720 - 360,
        s: 6 + Math.random() * 8,
      })),
    )
    const t = setTimeout(() => setPieces([]), 3200)
    return () => clearTimeout(t)
  }, [run])
  if (!pieces.length) return null
  return createPortal(
    <div className="confetti">
      {pieces.map((p) => (
        <i
          key={p.id}
          style={{
            left: p.x + '%',
            background: p.c,
            width: p.s,
            height: p.s * 0.45,
            animationDelay: p.d + 's',
            ['--r' as string]: p.r + 'deg',
          }}
        />
      ))}
    </div>,
    document.body,
  )
}
