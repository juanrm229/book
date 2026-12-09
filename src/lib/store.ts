import { useEffect, useState, useSyncExternalStore } from 'react'
import { subscribe } from './db'

/* ------------------------------------------------------------------ */
/* Settings – persisted in localStorage                                */
/* ------------------------------------------------------------------ */
export type ReaderTheme = 'paper' | 'white' | 'sepia' | 'sage' | 'lilac' | 'night'
export type ReaderFont = 'literata' | 'inter' | 'bricolage' | 'system-serif'
export type AiModel = 'claude-opus-5-5' | 'claude-sonnet-5-5' | 'claude-haiku-5-5'
export type Mood = 'santai' | 'penasaran' | 'fokus' | 'ngantuk' | 'galau' | 'petualang'

export interface Settings {
  onboarded: boolean
  name: string
  dailyGoal: number // minutes
  schedule: boolean[] // Mon..Sun
  targetLang: string
  englishLevel: 'A2' | 'B1' | 'B2' | 'C1'
  apiKey: string
  model: AiModel
  haptics: boolean
  // reader
  theme: ReaderTheme
  font: ReaderFont
  fontSize: number
  lineHeight: number
  margin: number
  justify: boolean
  paged: boolean
  tapToDefine: boolean
  hardRadar: boolean
  translateStyle: 'rasa' | 'santai' | 'harfiah'
  mood?: Mood
  moodDate?: string
  /** app look: follow the time of day, or pin light / dark */
  appearance: 'auto' | 'light' | 'dark'
}

const DEFAULTS: Settings = {
  onboarded: false,
  name: '',
  dailyGoal: 20,
  schedule: [true, true, true, true, true, true, true],
  targetLang: 'Bahasa Indonesia',
  englishLevel: 'B1',
  apiKey: '',
  model: 'claude-opus-5-5',
  haptics: true,
  theme: 'paper',
  font: 'literata',
  fontSize: 19,
  lineHeight: 1.65,
  margin: 22,
  justify: false,
  paged: true,
  tapToDefine: true,
  hardRadar: true,
  translateStyle: 'rasa',
  appearance: 'auto',
}

const KEY = 'lumi.settings.v1'
let current: Settings = (() => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
  } catch {
    return DEFAULTS
  }
})()
const subs = new Set<() => void>()

export function getSettings() {
  return current
}
export function setSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch }
  localStorage.setItem(KEY, JSON.stringify(current))
  subs.forEach((f) => f())
}
export function useSettings(): Settings {
  return useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => current,
  )
}

/* ------------------------------------------------------------------ */
/* Live query hook bound to the db change bus                          */
/* ------------------------------------------------------------------ */
type Topic = Parameters<typeof subscribe>[0]
export function useLive<T>(fn: () => Promise<T>, topics: Topic[], deps: unknown[] = []): T | undefined {
  const [v, setV] = useState<T>()
  useEffect(() => {
    let alive = true
    const run = () =>
      fn().then((r) => {
        if (alive) setV(r)
      })
    run()
    const offs = topics.map((t) => subscribe(t, run))
    return () => {
      alive = false
      offs.forEach((o) => o())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return v
}

/* ------------------------------------------------------------------ */
/* Object URLs for blobs (covers / assets) with caching                */
/* ------------------------------------------------------------------ */
const urlCache = new WeakMap<Blob, string>()
export function blobUrl(b?: Blob) {
  if (!b) return undefined
  let u = urlCache.get(b)
  if (!u) {
    u = URL.createObjectURL(b)
    urlCache.set(b, u)
  }
  return u
}
