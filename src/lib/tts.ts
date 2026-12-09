import { isNative } from './native'

type Native = typeof import('@capacitor-community/text-to-speech').TextToSpeech
let nativeTts: Native | null = null
async function nat() {
  if (!nativeTts) nativeTts = (await import('@capacitor-community/text-to-speech')).TextToSpeech
  return nativeTts
}

let token = 0

export function langCode(l?: string) {
  if (!l) return 'en-US'
  if (/^id|indonesia/i.test(l)) return 'id-ID'
  if (/^en/i.test(l)) return 'en-US'
  return l
}

/** Speak one chunk; resolves when finished (or rejects if cancelled) */
export async function speak(text: string, opts: { lang?: string; rate?: number } = {}) {
  const my = ++token
  const lang = langCode(opts.lang)
  const rate = opts.rate ?? 1
  if (isNative) {
    const t = await nat()
    await t.speak({ text, lang, rate, pitch: 1, volume: 1, category: 'playback' })
    if (my !== token) throw new Error('cancelled')
    return
  }
  if (!('speechSynthesis' in window)) throw new Error('TTS tidak tersedia di perangkat ini')
  await new Promise<void>((resolve, reject) => {
    const u = new SpeechSynthesisUtterance(text)
    u.lang = lang
    u.rate = rate
    const v = pickVoice(lang)
    if (v) u.voice = v
    u.onend = () => (my === token ? resolve() : reject(new Error('cancelled')))
    u.onerror = (e) => reject(new Error(e.error))
    speechSynthesis.speak(u)
  })
}

export async function stopSpeaking() {
  token++
  if (isNative) {
    ;(await nat()).stop().catch(() => {})
  } else if ('speechSynthesis' in window) speechSynthesis.cancel()
}

function pickVoice(lang: string) {
  const vs = speechSynthesis.getVoices()
  const base = lang.split('-')[0]
  return (
    vs.find((v) => v.lang === lang && /natural|neural|google|enhanced|premium/i.test(v.name)) ||
    vs.find((v) => v.lang === lang) ||
    vs.find((v) => v.lang.startsWith(base))
  )
}

/** Split a paragraph into sentence-ish chunks (engines choke on very long input) */
export function chunks(text: string) {
  const parts = text.match(/[^.!?…]+[.!?…]+["”’)]*\s*|[^.!?…]+$/g) || [text]
  const out: string[] = []
  let buf = ''
  for (const p of parts) {
    if ((buf + p).length > 280 && buf) {
      out.push(buf.trim())
      buf = ''
    }
    buf += p
  }
  if (buf.trim()) out.push(buf.trim())
  return out
}
