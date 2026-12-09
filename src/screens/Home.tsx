import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, Play, Settings as Cog } from 'lucide-react'
import { Books, Highlights, Sessions, Vocab } from '../lib/db'
import { setSettings, useLive, useSettings, type Mood } from '../lib/store'
import { go } from '../lib/router'
import { averageWpm, computeStreak, dayKey, fmtDuration, minutesByDay, minutesFor } from '../lib/stats'
import { PHASE, usePhase } from '../lib/phase'
import { Mascot, type MascotMood } from '../components/Mascot'
import { Aura } from '../components/Aura'
import { Cover } from '../components/Book3D'
import { ProgressRing } from '../components/ui'
import { addSampleBook, openImporter } from '../components/Importer'
import type { BookMeta } from '../lib/types'
import { latestReflection } from '../lib/reflections'
import { tap } from '../lib/native'

export const MOODS: Record<Mood, { label: string; emoji: string; face: MascotMood; hint: string; energy: number }> = {
  santai: { emoji: '☕', label: 'Santai', face: 'happy', energy: 0.35, hint: 'Seduh teh, nyalakan suara perapian. Satu bab saja sudah cukup.' },
  penasaran: { emoji: '🔍', label: 'Penasaran', face: 'surprised', energy: 0.65, hint: 'Ketuk kata yang asing, tanya Lumi apa saja soal ceritanya.' },
  fokus: { emoji: '🎯', label: 'Fokus', face: 'focus', energy: 0.2, hint: 'Mode fokus dan suara cokelat. Notifikasi bisa menunggu.' },
  ngantuk: { emoji: '🌙', label: 'Ngantuk', face: 'sleepy', energy: 0.1, hint: 'Tema malam dan suara hujan. Lumi ingat halaman terakhirmu.' },
  galau: { emoji: '🌧️', label: 'Galau', face: 'sad', energy: 0.3, hint: 'Kadang cerita orang lain membuat hati terasa lebih ringan.' },
  petualang: { emoji: '🧭', label: 'Petualang', face: 'star', energy: 0.85, hint: 'Buka buku yang belum pernah kamu sentuh.' },
}

/** short reflections for the quiet card; shown when you have no highlights yet */
const QUOTES: { text: string; by: string }[] = [
  { text: 'Jiwa akan diwarnai oleh pikiran-pikirannya.', by: 'Marcus Aurelius, Meditasi 5.16' },
  { text: 'Selagi kita menunda, hidup berlalu begitu saja.', by: 'Seneca, Surat 1' },
  { text: 'Bukan karena sesuatu itu sulit kita tak berani; karena kita tak berani, sesuatu jadi sulit.', by: 'Seneca, Surat 104' },
  { text: 'Yang mengganggu manusia bukan peristiwanya, melainkan pendapat mereka tentang peristiwa itu.', by: 'Epiktetos, Enchiridion 5' },
  { text: 'Berada di mana-mana berarti tidak berada di mana pun.', by: 'Seneca, Surat 2' },
]

const DURS = [5, 10, 20, 30]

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
    }, 34)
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
      return fresh[new Date().getDate() % Math.max(1, fresh.length)] || reading[0]
    case 'penasaran':
      return [...reading, ...fresh].sort((a, b) => (b.difficulty || 0) - (a.difficulty || 0))[0]
    default:
      return reading[0] || fresh[0]
  }
}

export default function Home() {
  const s = useSettings()
  const phase = usePhase()
  const P = PHASE[phase]
  const books = useLive(() => Books.all(), ['books']) || []
  const sessions = useLive(() => Sessions.all(), ['sessions']) || []
  const vocab = useLive(() => Vocab.all(), ['vocab']) || []
  const highlights = useLive(() => Highlights.all(), ['highlights']) || []

  const today = dayKey()
  const mood: Mood | undefined = s.moodDate === today ? s.mood : undefined
  const md = mood ? MOODS[mood] : undefined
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

  const reading = books.filter((b) => b.status === 'reading').sort((a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0))
  const pick = mood ? suggest(mood, books) : undefined
  // the book for today's session: what the mood suggests, else what you were reading, else the newest
  const focus = pick || reading[0] || [...books].sort((a, b) => b.addedAt - a.addedAt).find((b) => b.status !== 'finished')
  const upNext = books.filter((b) => b.id !== focus?.id && b.status !== 'finished').sort((a, b) => (b.lastOpenedAt || b.addedAt) - (a.lastOpenedAt || a.addedAt)).slice(0, 10)
  const dateStr = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })
  const leftInBook = focus ? minutesFor((1 - focus.progress) * focus.totalChars, wpm) : 0

  const [dur, setDur] = useState(() => {
    const v = Number(localStorage.getItem('lumi.sessionDur'))
    return DURS.includes(v) ? v : 10
  })
  const start = () => {
    if (!focus) return
    tap('medium')
    localStorage.setItem('lumi.sessionDur', String(dur))
    go(`read/${focus.id}?session=${dur}`)
  }

  // the quiet card: one of your own highlights (a new one each day), else a stoic line
  const quote = useMemo(() => {
    const day = Math.floor(Date.now() / 864e5)
    const ref = latestReflection()
    if (ref) return { text: ref.text, by: `${ref.bookTitle} · ${ref.prompt.replace(/\?$/, '')}`, mine: false, own: true, bookId: ref.bookId, hl: '' }
    const mine = highlights.filter((h) => h.text.length > 24 && h.text.length < 240)
    if (mine.length) {
      const h = mine[day % mine.length]
      const b = books.find((x) => x.id === h.bookId)
      return { text: h.text.trim(), by: b ? `${b.title}${b.author ? ', ' + b.author : ''}` : 'Sorotanmu', mine: true, own: false, bookId: h.bookId, hl: h.id }
    }
    return { ...QUOTES[day % QUOTES.length], mine: false, own: false, bookId: '', hl: '' }
  }, [highlights, books])

  // what Lumi wants to tell you right now, most relevant first
  const lines = useMemo(() => {
    const out: string[] = []
    const nm = s.name ? `, ${s.name}` : ''
    if (md) out.push(md.hint)
    if (todayMin >= s.dailyGoal) out.push(`Target hari ini sudah tercapai${nm}. Pelan-pelan saja sekarang.`)
    if (!books.length) out.push('Rakku masih kosong. Mau kita mulai dari satu buku?')
    if (focus && focus.progress > 0.6) out.push(`Tinggal ±${fmtDuration(leftInBook)} lagi menuju akhir “${focus.title}”.`)
    if (due) out.push(`${due} kata menunggu diulang. Sebentar saja.`)
    if (phase === 'night') out.push('Redupkan lampu. Satu bab, lalu tidur ya.')
    out.push('Tarik napas. Kita baca pelan-pelan hari ini.', 'Ketuk kata apa pun di buku, aku jelaskan artinya sesuai konteks.', 'Kalimat ruwet? Cari tanda ✦ di pinggir paragraf.')
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books.length, focus?.id, due, todayMin, s.name, mood, phase])
  const [line, setLine] = useState(0)
  useEffect(() => setLine(0), [mood])
  const say = useTypewriter(lines[line % lines.length] || '')

  const pickMood = (k: Mood) => {
    tap('medium')
    setSettings(k === mood ? { mood: undefined, moodDate: undefined } : { mood: k, moodDate: today })
  }

  return (
    <div className="screen home">
      <header className="h-top">
        <small className="eyebrow">{dateStr}</small>
        <button className="round-btn" onClick={() => go('settings')} aria-label="Pengaturan">
          <Cog size={20} />
        </button>
      </header>
      <h1 className="h-greet">
        {P.greet}
        {s.name ? `, ${s.name}` : ''}.
      </h1>
      <p className="h-line">{P.line}</p>

      <section className="ritual">
        <div className="ritual-orb">
          <Aura colors={P.aura} size="min(66vw, 290px)" energy={md?.energy ?? 0.4} line={P.dark ? 'rgba(255,255,255,.42)' : 'rgba(255,255,255,.75)'}>
            <Mascot
              flat
              shape="blob"
              color="#FFF4E8"
              mood={md?.face || 'calm'}
              size="min(30vw, 128px)"
              shadow={false}
              talking={say.typing}
              nap
              onTap={() => setLine((l) => l + 1)}
            />
          </Aura>
          <button className={`lumi-say ${say.typing ? 'typing' : ''}`} key={`${mood}-${line}`} onClick={() => setLine((l) => l + 1)}>
            {say.shown}
            <span className="caret" />
          </button>
        </div>

        {focus ? (
          <div className="ritual-panel">
            <button className="rp-book" onClick={() => go(`book/${focus.id}`)}>
              <Cover book={focus} className="rp-cover" />
              <div className="rp-info">
                <small className="eyebrow">{pick && mood ? 'Cocok untuk suasanamu' : focus.progress > 0 ? 'Lanjutkan' : 'Mulai baru'}</small>
                <b>{focus.title}</b>
                <span>
                  {focus.progress > 0 ? `${Math.round(focus.progress * 100)}% · ±${fmtDuration(leftInBook)} lagi` : focus.author || 'Siap dibaca'}
                </span>
              </div>
              <ChevronRight size={18} />
            </button>
            {focus.progress > 0 && (
              <div className="bar thin">
                <i style={{ width: `${Math.max(3, focus.progress * 100)}%` }} />
              </div>
            )}
            <div className="dur" role="radiogroup" aria-label="Lama sesi">
              {DURS.map((m) => (
                <button key={m} role="radio" aria-checked={dur === m} className={dur === m ? 'on' : ''} onClick={() => (tap(), setDur(m))}>
                  {m}
                  <small>mnt</small>
                </button>
              ))}
            </div>
            <button className="btn primary big wide" onClick={start}>
              <Play size={18} fill="currentColor" /> Mulai sesi {dur} menit
            </button>
          </div>
        ) : (
          <div className="ritual-panel empty">
            <h3>{books.length ? 'Semua buku sudah tamat' : 'Rakmu masih kosong'}</h3>
            <p className="muted">EPUB, PDF, TXT, DOCX, sampai komik CBZ. Semua tersimpan di perangkatmu.</p>
            <div className="row gap-s">
              <button className="btn primary" onClick={openImporter}>
                Tambah buku
              </button>
              <button className="btn" onClick={async () => go(`book/${(await addSampleBook()).id}`)}>
                Coba cerita contoh
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="checkin">
        <h2 className="serif-h">Bagaimana perasaanmu hari ini?</h2>
        <div className="moods">
          {(Object.keys(MOODS) as Mood[]).map((k) => (
            <button key={k} className={`mood ${mood === k ? 'on' : ''}`} onClick={() => pickMood(k)} aria-pressed={mood === k}>
              <span className="mood-dot">{MOODS[k].emoji}</span>
              <small>{MOODS[k].label}</small>
            </button>
          ))}
        </div>
      </section>

      <section className={`quote ${quote.mine ? 'mine' : ''}`} onClick={() => quote.mine && go(`read/${quote.bookId}?hl=${quote.hl}`)}>
        <small className="eyebrow">{quote.own ? 'Refleksimu' : quote.mine ? 'Dari sorotanmu' : 'Untuk direnungkan'}</small>
        <blockquote>{quote.text}</blockquote>
        <cite>{quote.by}</cite>
      </section>

      <section className="rhythm" onClick={() => go('stats')}>
        <div className="rh-head">
          <div>
            <small className="eyebrow">Ritme minggu ini</small>
            <b className="rh-big">
              {Math.round(todayMin)}
              <span> / {s.dailyGoal} menit hari ini</span>
            </b>
          </div>
          <div className="rh-streak">
            <b>{streak}</b>
            <small>hari beruntun</small>
          </div>
        </div>
        <div className="rh-days">
          {week.map((w) => (
            <span key={w.k} className={`${w.k === today ? 'today' : ''} ${w.min >= s.dailyGoal ? 'full' : ''}`}>
              <ProgressRing value={w.min / s.dailyGoal} size={36} stroke={4} color="currentColor" track="rgba(128,128,128,.18)">
                {w.min >= s.dailyGoal ? '✓' : ''}
              </ProgressRing>
              <em>{w.d}</em>
            </span>
          ))}
        </div>
      </section>

      <div className="duo">
        <button className="mini" onClick={() => go(due ? 'review' : 'vocab')}>
          <span className="mini-art">
            <Mascot flat shape="bun" color={P.aura[1]} mood={due ? 'focus' : 'love'} size={58} shadow={false} arms={false} track={false} />
          </span>
          <b>{due || vocab.length}</b>
          <small>{due ? 'kata siap diulang' : 'kata tersimpan'}</small>
        </button>
        <button className="mini" onClick={() => go('story')}>
          <span className="mini-art">
            <Mascot flat shape="drop" color={P.aura[2]} mood="star" size={58} shadow={false} arms={false} track={false} />
          </span>
          <b>Rekap</b>
          <small>kisah membacamu</small>
        </button>
      </div>

      {upNext.length > 0 && (
        <section className="next-shelf">
          <div className="sec-head">
            <h2 className="serif-h">Berikutnya</h2>
            <button className="link" onClick={() => go('library')}>
              Rak <ChevronRight size={16} />
            </button>
          </div>
          <div className="hscroll shelf-scroll">
            {upNext.map((b) => (
              <button key={b.id} className="shelf-book" onClick={() => go(`book/${b.id}`)}>
                <div className="shelf-cover">
                  <Cover book={b} />
                </div>
                <b>{b.title}</b>
                <small>{b.progress > 0 ? `${Math.round(b.progress * 100)}% dibaca` : b.author}</small>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
