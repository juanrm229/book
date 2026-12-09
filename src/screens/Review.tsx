import { useEffect, useMemo, useState } from 'react'
import { X, Volume2 } from 'lucide-react'
import { Vocab } from '../lib/db'
import { review, type Grade } from '../lib/srs'
import { back, go } from '../lib/router'
import { speak } from '../lib/tts'
import { tap } from '../lib/native'
import { Mascot, type MascotMood } from '../components/Mascot'
import { Confetti } from '../components/ui'
import type { VocabItem } from '../lib/types'

const GRADES: { g: Grade; label: string; color: string; mood: MascotMood }[] = [
  { g: 0, label: 'Lupa', color: '#F4A08A', mood: 'sad' },
  { g: 1, label: 'Susah', color: '#F6C75E', mood: 'sweat' },
  { g: 2, label: 'Bisa', color: '#A9CBF5', mood: 'happy' },
  { g: 3, label: 'Gampang', color: '#C3E3AD', mood: 'star' },
]

export default function Review() {
  const [queue, setQueue] = useState<VocabItem[] | null>(null)
  const [i, setI] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [mood, setMood] = useState<MascotMood>('focus')
  const [stats, setStats] = useState({ good: 0, again: 0 })
  const [confetti, setConfetti] = useState(0)

  useEffect(() => {
    Vocab.all().then((all) =>
      setQueue(
        all
          .filter((v) => v.due <= Date.now())
          .sort((a, b) => a.due - b.due)
          .slice(0, 25),
      ),
    )
  }, [])

  const card = queue?.[i]
  const done = queue && i >= queue.length
  useEffect(() => {
    if (done && queue?.length) setConfetti(1)
  }, [done, queue])

  const sentence = useMemo(() => {
    if (!card) return null
    const w = card.word
    const idx = card.sentence.toLowerCase().indexOf(w.toLowerCase())
    if (idx < 0) return <>{card.sentence}</>
    return (
      <>
        {card.sentence.slice(0, idx)}
        <mark>{flipped ? card.sentence.slice(idx, idx + w.length) : '＿'.repeat(Math.min(8, Math.max(3, w.length / 1.5)))}</mark>
        {card.sentence.slice(idx + w.length)}
      </>
    )
  }, [card, flipped])

  const grade = async (g: Grade) => {
    if (!card || !queue) return
    tap(g === 0 ? 'heavy' : 'light')
    setMood(GRADES[g].mood)
    await Vocab.put(review(card, g))
    setStats((s) => (g === 0 ? { ...s, again: s.again + 1 } : { ...s, good: s.good + 1 }))
    if (g === 0) setQueue([...queue, { ...card }])
    setTimeout(() => {
      setFlipped(false)
      setI(i + 1)
      setMood('focus')
    }, 350)
  }

  if (!queue) return <div className="screen review center" />

  if (done || !card) {
    return (
      <div className="screen review done">
        <Confetti run={confetti} />
        <div className="review-done">
          <Mascot flat shape="drop" color="#F6C75E" mood="star" size="min(52vw, 220px)" shadow={false} />
          <h1 className="mega">{queue.length ? 'Sesi selesai. Bagus sekali.' : 'Belum ada yang perlu diulang.'}</h1>
          {queue.length > 0 && (
            <div className="done-tiles">
              <div style={{ background: '#C3E3AD' }}>
                <b>{stats.good}</b>
                <small>ingat</small>
              </div>
              <div style={{ background: '#F4A08A' }}>
                <b>{stats.again}</b>
                <small>diulang</small>
              </div>
            </div>
          )}
          <button className="pill-btn big" onClick={() => go('vocab', { replace: true })}>
            Kembali ke Kosakata
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="screen review">
      <header className="review-top">
        <button className="round-btn glass" onClick={() => back('vocab')} aria-label="Tutup">
          <X size={22} />
        </button>
        <div className="review-bar">
          <i style={{ width: `${(i / queue.length) * 100}%` }} />
        </div>
        <span>
          {i + 1}/{queue.length}
        </span>
      </header>

      <div className="review-mascot">
        <Mascot flat shape="mountain" color="#F6C75E" mood={mood} size={140} headband={mood === 'sweat'} shadow={false} />
      </div>

      <div className={`flash ${flipped ? 'flipped' : ''}`} onClick={() => (tap(), setFlipped(true))}>
        <div className="flash-inner">
          <div className="flash-face front">
            <small className="eyebrow">{card.bookTitle || 'Kata'}</small>
            <h2 className="flash-word">{card.lemma || card.word}</h2>
            <p className="flash-sentence">{sentence}</p>
            <span className="flash-hint">Ketuk untuk lihat arti</span>
          </div>
          <div className="flash-face back">
            <div className="row between">
              <h2 className="flash-word sm">{card.lemma || card.word}</h2>
              <button
                className="round-btn light"
                onClick={(e) => {
                  e.stopPropagation()
                  speak(card.lemma || card.word, { lang: 'en-US', rate: 0.9 }).catch(() => {})
                }}
                aria-label="Ucapkan"
              >
                <Volume2 size={18} />
              </button>
            </div>
            {card.ipa && <span className="ipa">{card.ipa}</span>}
            <p className="flash-meaning">{card.meaning}</p>
            {card.simple && <p className="muted small">{card.simple}</p>}
            <p className="flash-sentence sm">{sentence}</p>
          </div>
        </div>
      </div>

      <div className={`grades ${flipped ? 'show' : ''}`}>
        {GRADES.map((g) => (
          <button key={g.g} style={{ background: g.color }} onClick={() => grade(g.g)} disabled={!flipped}>
            {g.label}
          </button>
        ))}
      </div>
    </div>
  )
}
