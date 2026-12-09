/** Short reflections written at the end of a reading session (kept on this device). */
export interface Reflection {
  id: string
  bookId: string
  bookTitle: string
  prompt: string
  text: string
  minutes: number
  at: number
}

const KEY = 'lumi.reflections.v1'

export const PROMPTS = [
  'Satu hal yang ingin kamu ingat dari bacaan tadi?',
  'Kalimat mana yang paling terasa untukmu?',
  'Apa yang berubah dalam pikiranmu setelah membaca?',
  'Kalau tokohnya bisa mendengarmu, apa yang ingin kamu katakan?',
  'Bagian mana yang membuatmu berhenti sejenak?',
]

export function promptOfDay() {
  return PROMPTS[Math.floor(Date.now() / 864e5) % PROMPTS.length]
}

export function allReflections(): Reflection[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]')
  } catch {
    return []
  }
}

export function addReflection(r: Omit<Reflection, 'id' | 'at'>) {
  const list = allReflections()
  list.unshift({ ...r, id: Math.random().toString(36).slice(2), at: Date.now() })
  localStorage.setItem(KEY, JSON.stringify(list.slice(0, 200)))
}

export function latestReflection(withinMs = 36 * 3600e3): Reflection | undefined {
  const r = allReflections()[0]
  return r && Date.now() - r.at < withinMs ? r : undefined
}
