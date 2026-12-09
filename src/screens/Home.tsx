import { useEffect, useMemo, useState } from 'react'
import { Flame, Play, Settings as Cog, Sparkles } from 'lucide-react'
import { Books, Sessions, Vocab } from '../lib/db'
import { setSettings, useLive, useSettings, type Mood } from '../lib/store'
import { go } from '../lib/router'
import { averageWpm, computeStreak, dayKey, fmtDuration, minutesByDay, minutesFor } from '../lib/stats'
import { Mascot, type MascotMood, type MascotShape } from '../components/Mascot'
import { Book3D, Cover } from '../components/Book3D'
import { Chip, ProgressRing } from '../components/ui'
import { addSampleBook, openImporter } from '../components/Importer'
import type { BookMeta } from '../lib/types'
import { tap } from '../lib/native'

export const MOODS: Record<
  Mood,
  { label: string; bg: string; fg: string; body: string; shape: MascotShape; face: MascotMood; headline: string; hint: string; headband?: boolean }
> = {
  santai: { label: 'Santai', bg: '#F7A8D8', fg: '#141414', body: '#F05A28', shape: 'cloud', face: 'happy', headline: 'SANTAI DULU, BACA PELAN-PELAN', hint: 'Nyalakan suara perapian, seduh teh. Satu bab saja sudah cukup.' },
  penasaran: { label: 'Penasaran', bg: '#FFD93B', fg: '#141414', body: '#22B35E', shape: 'mountain', face: 'surprised', headline: 'PENASARAN? AYO GALI!', hint: 'Tap kata yang aneh, tanya Lumi apa saja soal ceritanya.' },
  fokus: { label: 'Fokus', bg: '#3D7BFF', fg: '#ffffff', body: '#FFD93B', shape: 'bun', face: 'focus', headline: 'MODE FOKUS: ON', hint: 'Mode fokus + suara cokelat. Notifikasi? Nanti saja.' },
  ngantuk: { label: 'Ngantuk', bg: '#6B4EFF', fg: '#ffffff', body: '#8EC9FF', shape: 'blob', face: 'sleepy', headline: 'BACA SEBELUM TIDUR?', hint: 'Tema malam & suara hujan. Lumi ingatkan posisi terakhirmu.' },
  galau: { label: 'Galau', bg: '#8EC9FF', fg: '#141414', body: '#6B4EFF', shape: 'drop', face: 'sad', headline: 'GALAU? BUKU NGERTI KOK', hint: 'Kadang cerita orang lain bikin hati lebih ringan.' },
  petualang: { label: 'Petualang', bg: '#22B35E', fg: '#ffffff', body: '#FFD93B', shape: 'mountain', face: 'star', headline: 'SIAP PETUALANGAN BARU!', hint: 'Mulai buku yang belum pernah kamu buka.', headband: true },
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
    if (todayMin >= s.dailyGoal) out.push(`Target hari ini beres${nm}! Aku bangga banget 🎉`)
    else if (streak > 0 && scheduledToday && todayMin === 0 && hour >= 17) out.push(`Streak ${streak} harimu nungguin! 5 menit aja yuk 🔥`)
    if (!books.length) out.push('Kasih aku buku dong... aku lapar 📚')
    if (current && current.progress > 0.6) out.push(`Tinggal ±${fmtDuration(leftInBook)} lagi buat namatin “${current.title}”!`)
    if (due) out.push(`${due} kata lagi kangen kamu. Ulang sebentar?`)
    if (hour >= 22 || hour < 4) out.push('Udah malam... satu bab, terus tidur ya 🌙')
    else if (current) out.push(`Lanjut “${current.title}”? Aku ingat halamanmu kok.`)
    out.push(
      'Usap aku pelan-pelan deh 🥰',
      'Tap kata apa pun di buku, aku kasih artinya sesuai konteks.',
      'Pilih kalimat → Terjemah → “Rasa Asli”. Gaya penulisnya tetap kerasa!',
      'Coba guncang HP-mu... eh, jangan keras-keras 😵',
      'Kalau kalimatnya ruwet, cari tanda ✦ di pinggir paragraf.',
    )
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books.length, current?.id, due, todayMin, streak, s.name])
  const [line, setLine] = useState(0)
  const say = useTypewriter(lines[line % lines.length] || '')

  return (
    <div className="screen home">
      <section className="hero" style={{ background: md.bg, color: md.fg }}>
        <header className="topbar">
          <span className="wordmark">Lumi®</span>
          <button className="round-btn" style={{ background: md.body, color: md.fg === '#ffffff' ? '#141414' : '#fff' }} onClick={() => go('settings')} aria-label="Pengaturan">
            <Cog size={22} />
          </button>
        </header>
        <div className="hero-mascot">
          <div className={`lumi-bubble ${say.typing ? 'typing' : ''}`} key={line} onClick={() => setLine((l) => l + 1)}>
            {say.shown}
            <span className="caret" />
          </div>
          <Mascot
            shape={md.shape}
            color={md.body}
            mood={mood ? md.face : 'calm'}
            size="min(72vw, 330px)"
            headband={md.headband}
            shadow={false}
            talking={say.typing}
            nap
            onTap={() => setLine((l) => l + 1)}
          />
        </div>
        <h1 className="mega hero-title">{mood ? md.headline : `${greet}${s.name ? ', ' + s.name.toUpperCase() : ''}! LAGI MOOD APA?`}</h1>
        <p className="hero-date">{mood ? md.hint : dateStr}</p>
        <div className="mood-chips">
          {(Object.keys(MOODS) as Mood[]).map((k) => (
            <Chip key={k} active={mood === k} onClick={() => setSettings({ mood: k, moodDate: today })}>
              {MOODS[k].label}
            </Chip>
          ))}
        </div>
        {mood && pick && (
          <button className="hero-pick" onClick={() => go(`book/${pick.id}`)}>
            <Cover book={pick} className="hero-pick-cover" />
            <div>
              <small>Lumi pilihkan buat kamu</small>
              <b>{pick.title}</b>
            </div>
            <Sparkles size={20} />
          </button>
        )}
      </section>

      <div className="home-body">
        {current ? (
          <section className="continue card" onClick={() => go(`book/${current.id}`)}>
            <div className="continue-book">
              <Book3D book={current} width={92} angle={-22} interactive={false} />
            </div>
            <div className="continue-info">
              <small className="eyebrow">Lanjut baca</small>
              <h3 className="title-lg">{current.title}</h3>
              <p className="muted small">{current.author}</p>
              <div className="bar">
                <i style={{ width: `${current.progress * 100}%`, background: current.color }} />
              </div>
              <p className="tiny">
                {Math.round(current.progress * 100)}% · ±{fmtDuration(leftInBook)} lagi
              </p>
            </div>
            <button
              className="play-btn"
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
          <section className="empty card">
            <Mascot shape="bun" color="#C9B6FF" mood="sad" size={130} />
            <h3 className="title-lg">Rakmu masih kosong!</h3>
            <p className="muted">Masukkan EPUB, PDF, TXT, DOCX, atau komik CBZ. Semua disimpan di perangkatmu.</p>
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

        <section className="tiles">
          <button className="tile tile-goal" onClick={() => go('stats')}>
            <ProgressRing value={todayMin / s.dailyGoal} size={76} stroke={9} color="#141414" track="rgba(0,0,0,.12)">
              <b>{Math.round(todayMin)}</b>
            </ProgressRing>
            <div>
              <small>Hari ini</small>
              <b>
                {Math.round(todayMin)}/{s.dailyGoal} mnt
              </b>
            </div>
          </button>
          <button className="tile tile-streak" onClick={() => go('stats')}>
            <Flame size={30} fill="#FFD93B" />
            <b className="big-num">{streak}</b>
            <small>hari beruntun</small>
          </button>
          <button className="tile tile-vocab" onClick={() => go(due ? 'review' : 'vocab')}>
            <b className="big-num">{due}</b>
            <small>{due ? 'kata siap diulang' : 'kata tersimpan: ' + vocab.length}</small>
          </button>
        </section>

        {upNext.length > 0 && (
          <section>
            <div className="sec-head">
              <h2 className="display-sm">Berikutnya</h2>
              <button className="link" onClick={() => go('library')}>
                Lihat rak
              </button>
            </div>
            <div className="hscroll">
              {upNext.map((b) => (
                <button key={b.id} className="mini-book" onClick={() => go(`book/${b.id}`)}>
                  <div className="mini-block" style={{ background: b.color }}>
                    <span className="mini-pct">{b.progress ? (b.progress * 100).toFixed(1) + '%' : 'Baru'}</span>
                    <Cover book={b} className="mini-cover" />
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
