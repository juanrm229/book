/** Flesch–Kincaid grade level (English-centric, still a decent signal for other Latin-script text) */
export function readingGrade(text: string) {
  const sentences = Math.max(1, (text.match(/[.!?]+[\s"”’)]/g) || []).length)
  const words = text.match(/[A-Za-zÀ-ÿ'’]+/g) || []
  if (words.length < 50) return undefined
  let syll = 0
  for (const w of words) syll += syllables(w)
  const g = 0.39 * (words.length / sentences) + 11.8 * (syll / words.length) - 15.59
  return Math.max(1, Math.min(18, Math.round(g * 10) / 10))
}

function syllables(word: string) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '')
  if (w.length <= 3) return 1
  const m = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,2}/g)
  return Math.max(1, m ? m.length : 1)
}

export function difficultyLabel(g?: number): { label: string; level: 0 | 1 | 2 | 3 } {
  if (g === undefined) return { label: 'Santai', level: 0 }
  if (g < 6) return { label: 'Ringan', level: 0 }
  if (g < 9) return { label: 'Sedang', level: 1 }
  if (g < 12) return { label: 'Menantang', level: 2 }
  return { label: 'Berat', level: 3 }
}
