import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Minus, Plus, Settings as Cog } from 'lucide-react'
import { Books, Sessions, Vocab } from '../lib/db'
import { setSettings, useLive, useSettings } from '../lib/store'
import { go } from '../lib/router'
import { averageWpm, bestStreak, computeStreak, dayKey, fmtDuration, minutesByDay, weekdayIdx } from '../lib/stats'
import { tap } from '../lib/native'
import { Mascot } from '../components/Mascot'
import { ProgressRing } from '../components/ui'

const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']

/** Little face tile for the calendar (Langvi-style study calendar) */
function FaceTile({ level, today, future }: { level: 0 | 1 | 2 | 3; today: boolean; future: boolean }) {
  const bg = future ? 'transparent' : ['#E8E4DA', '#BFE3FF', '#FFE27A', '#C6F432'][level]
  return (
    <div className={`face-tile ${today ? 'today' : ''} ${future ? 'future' : ''}`} style={{ background: bg }}>
      {!future && (
        <svg viewBox="0 0 40 40">
          {level === 0 ? (
            <path d="M12 18h5M23 18h5M16 27h8" stroke="#9a948a" strokeWidth="2.6" strokeLinecap="round" />
          ) : level === 3 ? (
            <>
              <path d="M10 19q4-6 8 0M22 19q4-6 8 0" stroke="#141414" strokeWidth="2.6" fill="none" strokeLinecap="round" />
              <path d="M13 24h14a7 7 0 0 1-14 0z" fill="#141414" />
            </>
          ) : (
            <>
              <circle cx="14" cy="18" r={level === 2 ? 3.4 : 2.8} fill="#141414" />
              <circle cx="26" cy="18" r={level === 2 ? 3.4 : 2.8} fill="#141414" />
              <path d={level === 2 ? 'M14 25q6 6 12 0' : 'M16 26q4 3 8 0'} stroke="#141414" strokeWidth="2.6" fill="none" strokeLinecap="round" />
            </>
          )}
        </svg>
      )}
    </div>
  )
}

export default function Stats() {
  const s = useSettings()
  const sessions = useLive(() => Sessions.all(), ['sessions']) || []
  const books = useLive(() => Books.all(), ['books']) || []
  const vocab = useLive(() => Vocab.all(), ['vocab']) || []
  const [monthOff, setMonthOff] = useState(0)

  const byDay = useMemo(() => minutesByDay(sessions), [sessions])
  const today = dayKey()
  const todayMin = byDay.get(today) || 0
  const streak = computeStreak(byDay, s.schedule)
  const best = bestStreak(byDay)
  const totalMin = sessions.reduce((a, x) => a + x.seconds, 0) / 60
  const wpm = averageWpm(sessions)
  const finished = books.filter((b) => b.status === 'finished').length

  const level = (m: number): 0 | 1 | 2 | 3 => (m < 1 ? 0 : m < s.dailyGoal * 0.6 ? 1 : m < s.dailyGoal ? 2 : 3)

  // month grid
  const base = new Date()
  base.setDate(1)
  base.setMonth(base.getMonth() + monthOff)
  const monthName = base.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
  const first = weekdayIdx(base)
  const daysIn = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate()
  const cells: { key: string; d: number }[] = []
  for (let d = 1; d <= daysIn; d++) cells.push({ key: dayKey(new Date(base.getFullYear(), base.getMonth(), d)), d })
  const monthMin = cells.reduce((a, c) => a + (byDay.get(c.key) || 0), 0)
  const monthDays = cells.filter((c) => (byDay.get(c.key) || 0) >= 1).length

  // last 7 days bars
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (6 - i))
    return { label: DAYS[weekdayIdx(d)], min: byDay.get(dayKey(d)) || 0, today: i === 6 }
  })
  const maxW = Math.max(s.dailyGoal, ...week.map((w) => w.min))

  const bubble =
    todayMin < 1
      ? 'Belum baca hari ini. Satu halaman aja yuk!'
      : todayMin >= s.dailyGoal
        ? `Target tercapai! ${Math.round(todayMin)} menit 🎉`
        : `Kamu baca ${Math.round(todayMin)} menit hari ini!`

  return (
    <div className="screen stats">
      <section className="stats-hero">
        <header className="topbar">
          <span className="wordmark">Statistik</span>
          <button className="round-btn" onClick={() => go('settings')} aria-label="Pengaturan">
            <Cog size={22} />
          </button>
        </header>
        <div className="stats-big">
          <span className="giant">{Math.round(todayMin)}</span>
          <small>menit hari ini</small>
        </div>
        <div className="stats-mascot">
          <div className="speech">{bubble}</div>
          <Mascot shape="drop" color="#8EC9FF" mood={todayMin >= s.dailyGoal ? 'love' : todayMin > 0 ? 'happy' : 'sleepy'} size="min(56vw, 240px)" shadow={false} />
        </div>
        <div className="stats-ring">
          <ProgressRing value={todayMin / s.dailyGoal} size={92} stroke={11} color="#141414" track="rgba(0,0,0,.15)">
            <b>{Math.min(100, Math.round((todayMin / s.dailyGoal) * 100))}%</b>
          </ProgressRing>
        </div>
      </section>

      <div className="stats-body">
        <div className="trio">
          <div className="t-card" style={{ background: '#FFD93B' }}>
            <small>Beruntun</small>
            <b>{streak}</b>
            <span>hari · terbaik {best}</span>
          </div>
          <div className="t-card" style={{ background: '#F7A8D8' }}>
            <small>Kecepatan</small>
            <b>{wpm}</b>
            <span>kata/menit</span>
          </div>
          <div className="t-card" style={{ background: '#C6F432' }}>
            <small>Total</small>
            <b>{fmtDuration(totalMin)}</b>
            <span>
              {finished} buku tamat · {vocab.length} kata
            </span>
          </div>
        </div>

        <section className="card cal">
          <div className="cal-head">
            <button className="icon-btn" onClick={() => setMonthOff(monthOff - 1)} aria-label="Bulan sebelumnya">
              <ChevronLeft size={20} />
            </button>
            <div>
              <b>{monthName}</b>
              <small>
                {monthDays} hari baca · {fmtDuration(monthMin)}
              </small>
            </div>
            <button className="icon-btn" onClick={() => setMonthOff(Math.min(0, monthOff + 1))} disabled={monthOff >= 0} aria-label="Bulan berikutnya">
              <ChevronRight size={20} />
            </button>
          </div>
          <div className="cal-grid">
            {DAYS.map((d) => (
              <span key={d} className="cal-dow">
                {d}
              </span>
            ))}
            {Array.from({ length: first }, (_, i) => (
              <span key={'e' + i} />
            ))}
            {cells.map((c) => (
              <FaceTile key={c.key} level={level(byDay.get(c.key) || 0)} today={c.key === today} future={c.key > today} />
            ))}
          </div>
        </section>

        <section className="card">
          <h3 className="sec-title">7 hari terakhir</h3>
          <div className="bars">
            {week.map((w, i) => (
              <div key={i} className={`bar-col ${w.today ? 'today' : ''}`}>
                <span className="bar-val">{w.min >= 1 ? Math.round(w.min) : ''}</span>
                <div className="bar-track">
                  <i style={{ height: `${(w.min / maxW) * 100}%`, background: w.min >= s.dailyGoal ? '#22B35E' : '#141414' }} />
                  <em style={{ bottom: `${(s.dailyGoal / maxW) * 100}%` }} />
                </div>
                <small>{w.label}</small>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <h3 className="sec-title">Jadwal baca</h3>
          <p className="muted small">Hari libur tidak memutus streak.</p>
          <div className="sched">
            {DAYS.map((d, i) => (
              <button
                key={d}
                className={`sched-pill ${s.schedule[i] ? 'on' : ''}`}
                onClick={() => {
                  tap()
                  const next = [...s.schedule]
                  next[i] = !next[i]
                  setSettings({ schedule: next })
                }}
              >
                {d}
              </button>
            ))}
          </div>
          <div className="goal-row">
            <span>Target harian</span>
            <div className="stepper">
              <button onClick={() => setSettings({ dailyGoal: Math.max(5, s.dailyGoal - 5) })} aria-label="Kurangi">
                <Minus size={18} />
              </button>
              <b>{s.dailyGoal} mnt</b>
              <button onClick={() => setSettings({ dailyGoal: Math.min(240, s.dailyGoal + 5) })} aria-label="Tambah">
                <Plus size={18} />
              </button>
            </div>
          </div>
        </section>

        <button className="story-cta" onClick={() => go('story')}>
          <div>
            <b>Rekap Ceritamu</b>
            <small>Kisah membacamu, ala story ✨</small>
          </div>
          <Mascot shape="bun" color="#C6F432" mood="star" size={72} track={false} shadow={false} />
        </button>
      </div>
    </div>
  )
}
