import { useEffect, useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { Books, Sessions, Vocab } from '../lib/db'
import { useLive, useSettings } from '../lib/store'
import { back } from '../lib/router'
import { averageWpm, bestStreak, fmtDuration, minutesByDay } from '../lib/stats'
import { Mascot, type MascotMood, type MascotShape } from '../components/Mascot'
import { Cover } from '../components/Book3D'
import type { BookMeta } from '../lib/types'

interface Slide {
  bg: string
  shadow: string
  fg: string
  accent: string
  pre: string
  big: string
  post: string
  shape: MascotShape
  body: string
  mood: MascotMood
  book?: BookMeta
}

export default function Story() {
  const s = useSettings()
  const sessions = useLive(() => Sessions.all(), ['sessions']) || []
  const books = useLive(() => Books.all(), ['books']) || []
  const vocab = useLive(() => Vocab.all(), ['vocab']) || []
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)

  const slides = useMemo<Slide[]>(() => {
    const byDay = minutesByDay(sessions)
    const total = sessions.reduce((a, x) => a + x.seconds, 0) / 60
    const perBook = new Map<string, number>()
    for (const x of sessions) perBook.set(x.bookId, (perBook.get(x.bookId) || 0) + x.seconds)
    const topId = [...perBook.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
    const top = books.find((b) => b.id === topId)
    const bestDay = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0]
    const finished = books.filter((b) => b.status === 'finished').length
    const name = s.name || 'Kamu'
    return [
      { bg: '#2F5D50', shadow: '#22463c', fg: '#fff', accent: '#C3E3AD', pre: `${name} sudah membaca`, big: fmtDuration(total), post: 'bersama Lumi. Setiap menit dihitung ✨', shape: 'bun', body: '#C3E3AD', mood: 'happy' },
      top
        ? { bg: '#7A3B2E', shadow: '#5c2b21', fg: '#fff', accent: '#F6C75E', pre: 'Buku yang paling bikin betah', big: top.title, post: `${fmtDuration((perBook.get(top.id) || 0) / 60)} kamu habiskan di sini`, shape: 'cloud', body: '#F4A08A', mood: 'love', book: top }
        : { bg: '#7A3B2E', shadow: '#5c2b21', fg: '#fff', accent: '#F6C75E', pre: 'Rakmu menunggu', big: 'Buku pertama', post: 'Tambahkan satu, Lumi siap menemani.', shape: 'cloud', body: '#F4A08A', mood: 'calm' },
      { bg: '#3B3270', shadow: '#2a2352', fg: '#fff', accent: '#CFC3FF', pre: 'Kosakata baru', big: `${vocab.length} kata`, post: 'tersimpan dan dilatih — dari cerita yang kamu baca sendiri.', shape: 'drop', body: '#F6C75E', mood: 'star' },
      { bg: '#F3E3CF', shadow: '#d9c4aa', fg: '#2a211b', accent: '#C2643A', pre: 'Hari terbaikmu', big: bestDay ? `${Math.round(bestDay[1])} menit` : '—', post: bestDay ? new Date(bestDay[0] + 'T00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' }) : 'Belum ada catatan', shape: 'mountain', body: '#6FB08F', mood: 'surprised' },
      { bg: '#1F2A44', shadow: '#151d30', fg: '#fff', accent: '#A9CBF5', pre: 'Kecepatan bacamu', big: `${averageWpm(sessions)} kpm`, post: 'kata per menit. Bukan lomba, tapi keren juga ya.', shape: 'blob', body: '#F6C75E', mood: 'focus' },
      { bg: '#5A2D4E', shadow: '#43213a', fg: '#fff', accent: '#F6BCCC', pre: 'Streak terpanjang', big: `${bestStreak(byDay)} hari`, post: `${finished} buku tamat. Sampai jumpa di halaman berikutnya!`, shape: 'cloud', body: '#F6C75E', mood: 'star' },
    ]
  }, [sessions, books, vocab, s.name])

  useEffect(() => {
    if (paused) return
    const t = setTimeout(() => (i < slides.length - 1 ? setI(i + 1) : back('stats')), 5200)
    return () => clearTimeout(t)
  }, [i, paused, slides.length])

  const sl = slides[i]
  return (
    <div
      className="story"
      style={{ background: sl.shadow }}
      onPointerDown={() => setPaused(true)}
      onPointerUp={(e) => {
        setPaused(false)
        const x = e.clientX / window.innerWidth
        if (x < 0.3) setI(Math.max(0, i - 1))
        else if (i < slides.length - 1) setI(i + 1)
        else back('stats')
      }}
    >
      <div className="story-card" style={{ background: sl.bg, color: sl.fg }} key={i}>
        <div className="story-bars">
          {slides.map((_, k) => (
            <i key={k} className={k < i ? 'on' : k === i ? 'run' : ''} style={k === i && paused ? { animationPlayState: 'paused' } : undefined} />
          ))}
        </div>
        <div className="story-top">
          <span className="story-avatar">
            <Mascot flat shape="blob" color="#F4A08A" mood="happy" size={28} track={false} shadow={false} bounce={false} />
          </span>
          <b>Lumi</b>
          <small>Rekap</small>
          <button
            className="story-x"
            onPointerUp={(e) => {
              e.stopPropagation()
              back('stats')
            }}
            aria-label="Tutup"
          >
            <X size={22} />
          </button>
        </div>
        <p className="story-pre">{sl.pre}</p>
        <h1 className="story-big" style={{ color: sl.accent }}>
          {sl.big}
        </h1>
        <p className="story-post">{sl.post}</p>
        {sl.book && (
          <div className="story-book">
            <Cover book={sl.book} />
          </div>
        )}
        <span className="spark s1">✦</span>
        <span className="spark s2">✦</span>
        <span className="spark s3">✦</span>
        <div className="story-mascot">
          <Mascot flat shape={sl.shape} color={sl.body} mood={sl.mood} size="100%" shadow={false} />
        </div>
      </div>
    </div>
  )
}
