import { useEffect, useRef, useState } from 'react'
import { Sheet } from '../../components/ui'
import { Aura } from '../../components/Aura'
import { Mascot } from '../../components/Mascot'
import { PHASE, usePhase } from '../../lib/phase'
import { addReflection, promptOfDay } from '../../lib/reflections'
import { tap } from '../../lib/native'
import type { BookMeta } from '../../lib/types'

/** A quiet ring in the corner that fills as you read. Counts only active reading time. */
export function SessionRing({ minutes, seconds, onDone }: { minutes: number; seconds: () => number; onDone: () => void }) {
  const [sec, setSec] = useState(0)
  const fired = useRef(false)
  useEffect(() => {
    const t = window.setInterval(() => {
      const v = seconds()
      setSec(v)
      if (!fired.current && v >= minutes * 60) {
        fired.current = true
        onDone()
      }
    }, 1000)
    return () => clearInterval(t)
  }, [minutes, seconds, onDone])
  const frac = Math.min(1, sec / (minutes * 60))
  const left = Math.max(0, minutes * 60 - sec)
  const r = 9
  const c = 2 * Math.PI * r
  return (
    <div className={`session-ring ${frac >= 1 ? 'done' : ''}`} role="timer" aria-label={`Sisa sesi ${Math.ceil(left / 60)} menit`}>
      <svg width="24" height="24" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r={r} fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
        <circle
          cx="12"
          cy="12"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
          transform="rotate(-90 12 12)"
          style={{ transition: 'stroke-dashoffset 1s linear' }}
        />
      </svg>
      <span>{frac >= 1 ? 'Selesai' : `${Math.ceil(left / 60)} mnt`}</span>
    </div>
  )
}

/** End of a session: a breath, what you did, and one question to sit with. */
export function SessionEnd({
  open,
  minutes,
  words,
  book,
  onContinue,
  onFinish,
}: {
  open: boolean
  minutes: number
  words: number
  book: BookMeta
  onContinue: () => void
  onFinish: () => void
}) {
  const P = PHASE[usePhase()]
  const [text, setText] = useState('')
  const prompt = promptOfDay()
  const save = () => {
    if (text.trim()) addReflection({ bookId: book.id, bookTitle: book.title, prompt, text: text.trim(), minutes })
    tap('medium')
    onFinish()
  }
  return (
    <Sheet open={open} onClose={onContinue} tone="reader" className="session-sheet">
      <div className="se">
        <Aura colors={P.aura} size={170} energy={0.25} line="rgba(255,255,255,.7)">
          <Mascot flat shape="blob" color="#FFF4E8" mood="love" size={72} shadow={false} />
        </Aura>
        <h2 className="se-h">Sesi selesai.</h2>
        <p className="se-sub">
          {minutes} menit membaca dengan tenang{words > 30 ? ` · ±${words.toLocaleString('id-ID')} kata` : ''}.
        </p>
        <label className="se-prompt" htmlFor="reflect">
          {prompt}
        </label>
        <textarea id="reflect" className="se-input" rows={3} placeholder="Tulis pelan-pelan, satu atau dua kalimat…" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="se-actions">
          <button className="btn" onClick={onContinue}>
            Lanjut membaca
          </button>
          <button className="btn primary" onClick={save}>
            {text.trim() ? 'Simpan & selesai' : 'Selesai'}
          </button>
        </div>
      </div>
    </Sheet>
  )
}
