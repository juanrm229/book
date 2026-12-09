import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { ChevronRight, Play, Settings as Cog, Sparkles } from 'lucide-react'
import { Books, Sessions, Vocab } from '../lib/db'
import { setSettings, useLive, useSettings, type Mood } from '../lib/store'
import { go } from '../lib/router'
import { averageWpm, computeStreak, dayKey, fmtDuration, minutesByDay, minutesFor } from '../lib/stats'
import { Mascot, type MascotMood, type MascotShape } from '../components/Mascot'
import { Book3D, Cover } from '../components/Book3D'
import { ProgressRing } from '../components/ui'
import { addSampleBook, openImporter } from '../components/Importer'
import type { BookMeta } from '../lib/types'
import { tap } from '../lib/native'

export const MOODS: Record<
  Mood,
  { label: string; emoji: string; bg: string; fg: string; body: string; shape: MascotShape; face: MascotMood; headline: string; hint: string; headband?: boolean }
> = {
  santai: { emoji: '☕', label: 'Santai', bg: '#F7A8D8', fg: '#141414', body: '#F05A28', shape: 'cloud', face: 'happy', headline: 'SANTAI DULU, BACA PELAN-PELAN', hint: 'Nyalakan suara perapian, seduh teh. Satu bab saja sudah cukup.' },
  penasaran: { emoji: '🔍', label: 'Penasaran', bg: '#FFD93B', fg: '#141414', body: '#22B35E', shape: 'mountain', face: 'surprised', headline: 'PENASARAN? AYO GALI!', hint: 'Tap kata yang aneh, tanya Lumi apa saja soal ceritanya.' },
  fokus: { emoji: '🎯', label: 'Fokus', bg: '#3D7BFF', fg: '#ffffff', body: '#FFD93B', shape: 'bun', face: 'focus', headline: 'MODE FOKUS: ON', hint: 'Mode fokus + suara cokelat. Notifikasi? Nanti saja.' },
  ngantuk: { emoji: '😴', label: 'Ngantuk', bg: '#6B4EFF', fg: '#ffffff', body: '#8EC9FF', shape: 'blob', face: 'sleepy', headline: 'BACA SEBELUM TIDUR?', hint: 'Tema malam & suara hujan. Lumi ingatkan posisi terakhirmu.' },
  galau: { emoji: '🌧️', label: 'Galau', bg: '#8EC9FF', fg: '#141414', body: '#6B4EFF', shape: 'drop', face: 'sad', headline: 'GALAU? BUKU NGERTI KOK', hint: 'Kadang cerita orang lain bikin hati lebih ringan.' },
  petualang: { emoji: '🗺️', label: 'Petualang', bg: '#22B35E', fg: '#ffffff', body: '#FFD93B', shape: 'mountain', face: 'star', headline: 'SIAP PETUALANGAN BARU!', hint: 'Mulai buku yang belum pernah kamu buka.', headband: true },
}

/** Types a line out letter by letter (Lumi "speaks" while it types) */
function useTypewriter(text: string) {
  const [n, setN] = useState(0)
  useEffect(() => {
    setN(0)
    if (!text) return
    let i = 0
    const t = window.setInterval(() => {
      i += 1
      setN(i)
      if (i >= text.length) clearInterval(t)
    }, 32)
    return () => clearInterval(t)
  }, [text])
  return { shown: text.slice(0, n), typing: n < text.length }
}

function suggest(mood: Mood, books: BookMeta[]): BookMeta | undefined {
  const reading = books.filter((b) => b.status === 'reading').sort((a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0))
  const fresh = books.filter((b) => b.status === 'new' || b.status === 'next')
  switch (mood) {
    case 'fokus':
      return [...reading].sort((a, b) => b.progress - a.progress)[0] || fresh[0]
    case 'petualang':
      return fresh[Math.floor(Math.random() * fresh.length)] || reading[0]
    case 'penasaran':
      return [...reading, ...fresh].sort((a, b) => (b.difficulty || 0) - (a.difficulty || 0))[0]
    default:
      return reading[0] || fresh[0]
  }
}

export default function Home() {
  const s = useSettings()
  const books = useLive(() => Books.all(), ['books']) || []
  const sessions = useLive(() => Sessions.all(), ['sessions']) || []
  const vocab = useLive(() => Vocab.all(), ['vocab']) || []

  const today = dayKey()
  const mood: Mood | undefined = s.moodDate === today ? s.mood : undefined
  const md = MOODS[mood || 'santai']
  const byDay = useMemo(() => minutesByDay(sessions), [sessions])
  const todayMin = byDay.get(today) || 0
  const streak = computeStreak(byDay, s.schedule)
  const wpm = averageWpm(sessions)
  const due = vocab.filter((v) => v.due <= Date.now()).length
  const week = useMemo(() => {
    const out: { k: string; min: number; d: string }[] = []
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 864e5)
      out.push({ k: dayKey(d), min: byDay.get(dayKey(d)) || 0, d: 'MSSRKJS'[d.getDay()] })
    }
    return out
  }, [byDay])

  const current = [...books].filter((b) => b.status === 'reading').sort((a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0))[0]
  const pick = mood ? suggest(mood, books) : undefined
  const upNext = books.filter((b) => b.id !== current?.id && b.status !== 'finished').sort((a, b) => (b.lastOpenedAt || b.addedAt) - (a.lastOpenedAt || a.addedAt)).slice(0, 10)
  const hour = new Date().getHours()
  const greet = hour < 11 ? 'Pagi' : hour < 15 ? 'Siang' : hour < 19 ? 'Sore' : 'Malam'
  const dateStr = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })
  const leftInBook = current ? minutesFor((1 - current.progress) * current.totalChars, wpm) : 0

  // what Lumi wants to tell you right now, most urgent first
  const scheduledToday = s.schedule[(new Date().getDay() + 6) % 7]
  const lines = useMemo(() => {
    const out: string[] = []
    const nm = s.name ? `, ${s.name}` : ''
    if (mood) out.push(md.hint)
    if (todayMin >= s.dailyGoal) out.push(`Target hari ini beres${nm}! Aku bangga banget 🎉`)
    else if (streak > 0 && scheduledToday && todayMin === 0 && hour >= 17) out.push(`Streak ${streak} harimu nungguin! 5 menit aja yuk 🔥`)
    if (!books.length) out.push('Kasih aku buku dong... aku lapar 📚')
    if (current && current.progress > 0.6) out.push(`Tinggal ±${fmtDuration(leftInBook)} lagi buat namatin “${current.title}”!`)
    if (due) out.push(`${due} kata lagi kangen kamu. Ulang sebentar?`)
    if (hour >= 22 || hour < 4) out.push('Udah malam... satu bab, terus tidur ya 🌙')
    else if (current) out.push(`Lanjut “${current.title}”? Aku ingat halamanmu kok.`)
    if (!mood) out.push('Pilih mood di bawah, nanti aku carikan bacaan yang pas ✨')
    out.push(
      'Usap aku pelan-pelan deh 🥰',
      'Tap kata apa pun di buku, aku kasih artinya sesuai konteks.',
      'Pilih kalimat → Terjemah → “Rasa Asli”. Gaya penulisnya tetap kerasa!',
      'Coba guncang HP-mu... eh, jangan keras-keras 😵',
      'Kalimat ruwet? Cari tanda ✦ di pinggir paragraf.',
    )
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books.length, current?.id, due, todayMin, streak, s.name, mood])
  const [line, setLine] = useState(0)
  useEffect(() => setLine(0), [mood])
  const say = useTypewriter(lines[line % lines.length] || '')

  // mood switch = a circle of new colour spills out from the chip you tapped
  const stageRef = useRef<HTMLElement>(null)
  const [bg, setBg] = useState(md.bg)
  const [spill, setSpill] = useState<{ x: number; y: number; bg: string; k: number } | null>(null)
  useEffect(() => {
    if (!spill) setBg(md.bg)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [md.bg])
  const pickMood = (k: Mood, e: MouseEvent) => {
    tap('medium')
    if (k === mood) return
    const r = stageRef.current!.getBoundingClientRect()
    setSpill({ x: e.clientX - r.left, y: e.clientY - r.top, bg: MOODS[k].bg, k: Date.now() })
    window.setTimeout(() => setSettings({ mood: k, moodDate: today }), 260)
    window.setTimeout(() => {
      setBg(MOODS[k].bg)
      setSpill(null)
    }, 720)
  }

  // the stage gently parallaxes as you scroll
  useEffect(() => {
    let raf = 0
    const on = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        stageRef.current?.style.setProperty('--sy', String(Math.min(400, window.scrollY)))
      })
    }
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])

  return (
    <div className="screen home">
      <header className="home-top">
        <div className="home-hello">
          <small>{dateStr}</small>
          <h2>
            {greet}
            {s.name ? `, ${s.name}` : ''} <span className="wave">👋</span>
          </h2>
        </div>
        <button className="round-btn clay-white" onClick={() => go('settings')} aria-label="Pengaturan">
          <Cog size={22} />
        </button>
      </header>

      <section className={`stage ${md.fg === '#ffffff' ? 'on-dark' : ''}`} ref={stageRef} style={{ background: bg, color: md.fg }}>
        {spill && <div className="stage-spill" key={spill.k} style={{ ['--x' as string]: `${spill.x}px`, ['--y' as string]: `${spill.y}px`, background: spill.bg }} />}
        <div className="stage-scene">
          <div className="stage-sun" />
          <span className="spark" style={{ left: '62%', top: '44%' }}>✦</span>
          <span className="spark" style={{ left: '12%', top: '52%', fontSize: 14, animationDelay: '1.1s' }}>✦</span>
          <span className="spark" style={{ left: '86%', top: '12%', fontSize: 16, animationDelay: '2s' }}>✦</span>
          <h1 className="mega stage-title" key={`t${mood}`}>
            {mood ? md.headline : 'LAGI MOOD APA HARI INI?'}
          </h1>
          <div className={`lumi-bubble ${say.typing ? 'typing' : ''}`} key={`${mood}-${line}`} onClick={() => setLine((l) => l + 1)}>
            {say.shown}
            <span className="caret" />
          </div>
          <div className="stage-mascot" key={`m${mood}`}>
            <Mascot
              shape={md.shape}
              color={md.body}
              mood={mood ? md.face : 'calm'}
              size="min(64vw, 290px)"
              headband={md.headband}
              shadow={false}
              talking={say.typing}
              nap
              onTap={() => setLine((l) => l + 1)}
            />
          </div>
        </div>
        <div className="stage-tray">
          <div className="mood-chips">
            {(Object.keys(MOODS) as Mood[]).map((k) => (
              <button key={k} className={`mood-chip ${mood === k ? 'active' : ''}`} onClick={(e) => pickMood(k, e)}>
                <span>{MOODS[k].emoji}</span>
                {MOODS[k].label}
              </button>
            ))}
          </div>
          {mood && pick && (
            <button className="hero-pick" onClick={() => go(`book/${pick.id}`)}>
              <Cover book={pick} className="hero-pick-cover" />
              <div>
                <small>Lumi pilihkan buat mood ini</small>
                <b>{pick.title}</b>
              </div>
              <span className="hero-pick-go">
                <Sparkles size={18} />
              </span>
            </button>
          )}
        </div>
      </section>

      <div className="home-body">
        {current ? (
          <section className="now-card" onClick={() => go(`book/${current.id}`)}>
            <div className="now-book">
              <Book3D book={current} width={84} angle={-26} interactive={false} />
            </div>
            <div className="now-info">
              <small className="eyebrow">Lanjut baca</small>
              <h3>{current.title}</h3>
              <p>{current.author}</p>
              <div className="now-progress">
                <b>{Math.round(current.progress * 100)}%</b>
                <span>±{fmtDuration(leftInBook)} lagi</span>
              </div>
              <div className="bar">
                <i style={{ width: `${Math.max(3, current.progress * 100)}%` }} />
              </div>
            </div>
            <button
              className="play-btn accent"
              onClick={(e) => {
                e.stopPropagation()
                tap('medium')
                go(`read/${current.id}`)
              }}
              aria-label="Baca"
            >
              <Play size={24} fill="currentColor" />
            </button>
          </section>
        ) : books.length === 0 ? (
          <section className="empty-stage">
            <div className="empty-art">
              <Mascot shape="bun" color="#C9B6FF" mood="sad" size={120} />
            </div>
            <h3 className="display-sm">Rakmu masih kosong!</h3>
            <p className="muted">EPUB, PDF, TXT, DOCX, sampai komik CBZ. Semua tersimpan di perangkatmu.</p>
            <div className="row gap">
              <button className="btn primary" onClick={openImporter}>
                Tambah buku
              </button>
              <button className="btn" onClick={async () => go(`book/${(await addSampleBook()).id}`)}>
                Coba cerita contoh
              </button>
            </div>
          </section>
        ) : null}

        <section className="bento">
          <button className="bt bt-goal" onClick={() => go('stats')}>
            <ProgressRing value={todayMin / s.dailyGoal} size={92} stroke={11} color="#141414" track="rgba(20,20,20,.12)">
              <b>{Math.round((todayMin / s.dailyGoal) * 100)}%</b>
            </ProgressRing>
            <div className="bt-goal-info">
              <small>Target hari ini</small>
              <b className="bt-num">
                {Math.round(todayMin)}
                <span>/{s.dailyGoal} mnt</span>
              </b>
              <div className="week-bars">
                {week.map((w) => (
                  <span key={w.k} className={w.k === today ? 'today' : ''}>
                    <i style={{ height: `${Math.min(100, (w.min / s.dailyGoal) * 100)}%` }} />
                    <em>{w.d}</em>
                  </span>
                ))}
              </div>
            </div>
          </button>
          <button className="bt bt-streak" onClick={() => go('stats')}>
            <span className="bt-flame">🔥</span>
            <b className="bt-num">{streak}</b>
            <small>hari beruntun</small>
          </button>
          <button className="bt bt-vocab" onClick={() => go(due ? 'review' : 'vocab')}>
            <b className="bt-num">{due || vocab.length}</b>
            <small>{due ? 'kata siap diulang' : 'kata tersimpan'}</small>
            <span className="bt-peek">
              <Mascot shape="bun" color="#FFD93B" mood={due ? 'focus' : 'love'} size={72} shadow={false} arms={false} track={false} />
            </span>
          </button>
        </section>

        {upNext.length > 0 && (
          <section className="next-shelf">
            <div className="sec-head">
              <h2 className="display-sm">Berikutnya</h2>
              <button className="link" onClick={() => go('library')}>
                Lihat rak <ChevronRight size={16} />
              </button>
            </div>
            <div className="hscroll shelf-scroll">
              {upNext.map((b) => (
                <button key={b.id} className="shelf-book" onClick={() => go(`book/${b.id}`)}>
                  <div className="shelf-cover">
                    <Cover book={b} />
                    {b.progress > 0 ? <span className="sticker">{Math.round(b.progress * 100)}%</span> : <span className="sticker new">Baru</span>}
                  </div>
                  <b>{b.title}</b>
                  <small>{b.author}</small>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
