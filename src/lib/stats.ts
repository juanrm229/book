import { Books, Sessions, uid } from './db'
import { getSettings } from './store'
import type { BookMeta, ReadingSession } from './types'

export function dayKey(d: Date | number = new Date()) {
  const x = new Date(d)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}

export function minutesByDay(sessions: ReadingSession[]) {
  const m = new Map<string, number>()
  for (const s of sessions) m.set(s.date, (m.get(s.date) || 0) + s.seconds / 60)
  return m
}

/** Monday-first weekday index 0..6 */
export function weekdayIdx(d: Date) {
  return (d.getDay() + 6) % 7
}

/**
 * Streak = consecutive days with reading. Days not on the reading schedule
 * never break a streak; today only counts once you've read.
 */
export function computeStreak(byDay: Map<string, number>, schedule = getSettings().schedule) {
  let streak = 0
  const d = new Date()
  if (!(byDay.get(dayKey(d)) || 0)) d.setDate(d.getDate() - 1)
  for (let i = 0; i < 1000; i++) {
    const read = (byDay.get(dayKey(d)) || 0) >= 1
    if (read) streak++
    else if (schedule[weekdayIdx(d)]) break
    d.setDate(d.getDate() - 1)
  }
  return streak
}

export function bestStreak(byDay: Map<string, number>) {
  const keys = [...byDay.keys()].filter((k) => (byDay.get(k) || 0) >= 1).sort()
  let best = 0
  let cur = 0
  let prev: Date | null = null
  for (const k of keys) {
    const d = new Date(k + 'T00:00:00')
    if (prev && (d.getTime() - prev.getTime()) / 864e5 <= 1.01) cur++
    else cur = 1
    best = Math.max(best, cur)
    prev = d
  }
  return best
}

/** characters per minute → words per minute (≈5.7 chars/word incl. spaces) */
export function averageWpm(sessions: ReadingSession[]) {
  const good = sessions.filter((s) => s.seconds > 60 && s.chars > 0)
  const secs = good.reduce((a, s) => a + s.seconds, 0)
  const chars = good.reduce((a, s) => a + s.chars, 0)
  if (secs < 120) return 200
  const wpm = chars / 5.7 / (secs / 60)
  return Math.max(60, Math.min(700, Math.round(wpm)))
}

export function minutesFor(chars: number, wpm: number) {
  return Math.max(1, Math.round(chars / 5.7 / wpm))
}

export function fmtDuration(min: number) {
  if (min < 60) return `${Math.round(min)} mnt`
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return m ? `${h} j ${m} mnt` : `${h} jam`
}

/* ------------------------------------------------------------------ */
/* Session tracker used by the reader                                  */
/* ------------------------------------------------------------------ */
export class SessionTracker {
  private session: ReadingSession
  private lastActive = Date.now()
  private timer: number
  private startProgress: number
  private dirty = false
  private book: BookMeta

  constructor(book: BookMeta) {
    this.book = book
    this.startProgress = book.progress
    const now = Date.now()
    this.session = { id: uid(), bookId: book.id, date: dayKey(now), start: now, end: now, seconds: 0, chars: 0 }
    this.timer = window.setInterval(() => this.tick(), 5000)
    document.addEventListener('visibilitychange', this.onVis)
  }

  private onVis = () => {
    if (document.hidden) this.flush()
    else this.lastActive = Date.now()
  }

  /** call on any reading activity (page turn, scroll, tts, tap) */
  ping() {
    this.lastActive = Date.now()
  }

  setProgress(p: number) {
    const delta = Math.max(0, p - this.startProgress)
    this.session.chars = Math.round(delta * this.book.totalChars)
  }

  private tick() {
    if (document.hidden) return
    if (Date.now() - this.lastActive > 120_000) return // idle
    this.session.seconds += 5
    this.session.end = Date.now()
    this.dirty = true
    if (this.session.seconds % 30 === 0) this.flush()
  }

  async flush() {
    if (!this.dirty || this.session.seconds < 10) return
    this.dirty = false
    // a session spanning midnight is attributed to the start day; good enough
    await Sessions.put({ ...this.session })
    const b = await Books.get(this.book.id)
    if (b) {
      const added = this.session.seconds - (this.flushedSecs || 0)
      this.flushedSecs = this.session.seconds
      await Books.patch(b.id, { timeSpent: b.timeSpent + added })
    }
  }
  private flushedSecs = 0

  async stop() {
    clearInterval(this.timer)
    document.removeEventListener('visibilitychange', this.onVis)
    this.dirty = true
    await this.flush()
  }

  get seconds() {
    return this.session.seconds
  }
}
