import type { VocabItem } from './types'

export type Grade = 0 | 1 | 2 | 3 // lupa, susah, bisa, gampang

const DAY = 864e5

/** SM-2 flavoured scheduling, tuned for casual reading vocab */
export function review(v: VocabItem, g: Grade): VocabItem {
  let { ease, interval, reps, lapses } = v
  if (g === 0) {
    reps = 0
    lapses++
    interval = 0
    ease = Math.max(1.3, ease - 0.2)
  } else {
    reps++
    if (reps === 1) interval = g === 3 ? 3 : 1
    else if (reps === 2) interval = g === 3 ? 7 : g === 1 ? 2 : 4
    else interval = Math.round(interval * (g === 1 ? 1.2 : g === 3 ? ease * 1.3 : ease))
    ease = Math.max(1.3, ease + (g === 3 ? 0.15 : g === 1 ? -0.15 : 0))
  }
  const due = g === 0 ? Date.now() + 10 * 60_000 : Date.now() + interval * DAY
  return { ...v, ease, interval, reps, lapses, due }
}

export function strength(v: VocabItem) {
  // 0..1 how well the word is known
  return Math.max(0, Math.min(1, Math.log2(1 + v.interval) / 5))
}

export function newVocabFields() {
  return { due: Date.now(), interval: 0, ease: 2.5, reps: 0, lapses: 0 }
}
