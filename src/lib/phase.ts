import { useEffect, useState } from 'react'
import { useSettings } from './store'
import { setStatusBar } from './native'

/** The app breathes with the day: warm sunrise → soft daylight → dusk → deep night. */
export type Phase = 'dawn' | 'day' | 'dusk' | 'night'

export function phaseAt(h: number, appearance: 'auto' | 'light' | 'dark' = 'auto'): Phase {
  if (appearance === 'dark') return 'night'
  const p: Phase = h >= 5 && h < 10 ? 'dawn' : h >= 10 && h < 16 ? 'day' : h >= 16 && h < 19 ? 'dusk' : 'night'
  if (appearance === 'light' && (p === 'dusk' || p === 'night')) return h >= 16 ? 'day' : 'dawn'
  return p
}

export const PHASE: Record<Phase, { greet: string; line: string; aura: [string, string, string]; bg: string; lumi: string; dark: boolean }> = {
  dawn: { greet: 'Selamat pagi', line: 'Pagi yang tenang untuk memulai bab baru.', aura: ['#FF9A5A', '#FFC94A', '#FF6F91'], bg: '#FBF3EA', lumi: '#FF8A4C', dark: false },
  day: { greet: 'Selamat siang', line: 'Sejenak menepi dari ramainya hari.', aura: ['#6FA8FF', '#A98BFF', '#FFD27A'], bg: '#F5F2EC', lumi: '#5B8CFF', dark: false },
  dusk: { greet: 'Selamat sore', line: 'Langit melambat. Kamu juga boleh.', aura: ['#FF7A59', '#B45CFF', '#FFB36B'], bg: '#1F1726', lumi: '#FF9466', dark: true },
  night: { greet: 'Selamat malam', line: 'Satu bab pelan sebelum terlelap.', aura: ['#5B5BFF', '#9B6BFF', '#33C3D6'], bg: '#0C0D12', lumi: '#A996FF', dark: true },
}

/** current phase, re-checked every minute; also paints <html data-phase> + theme-color */
export function usePhase(apply = false): Phase {
  const { appearance } = useSettings()
  const [h, setH] = useState(() => new Date().getHours())
  useEffect(() => {
    const t = window.setInterval(() => setH(new Date().getHours()), 60_000)
    return () => clearInterval(t)
  }, [])
  const p = phaseAt(h, appearance)
  useEffect(() => {
    if (!apply) return
    document.documentElement.dataset.phase = p
    document.documentElement.style.colorScheme = PHASE[p].dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', PHASE[p].bg)
    if (!document.querySelector('.reader')) setStatusBar(PHASE[p].bg, PHASE[p].dark)
  }, [p, apply])
  return p
}

/** Lumi's body colour for the current light */
export function useLumi() {
  return PHASE[usePhase()].lumi
}

/** colours of the app chrome right now (used when leaving the reader) */
export function currentChrome(): [string, boolean] {
  const p = (document.documentElement.dataset.phase as Phase) || 'dawn'
  return [PHASE[p].bg, PHASE[p].dark]
}
