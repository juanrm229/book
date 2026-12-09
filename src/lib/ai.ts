import Anthropic from '@anthropic-ai/sdk'
import { Cache } from './db'
import { getSettings } from './store'

/* ------------------------------------------------------------------ */
/* Client                                                              */
/* ------------------------------------------------------------------ */
export type AiErrorKind = 'nokey' | 'auth' | 'rate' | 'network' | 'refusal' | 'aborted' | 'other'
export class AiError extends Error {
  kind: AiErrorKind
  constructor(kind: AiErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}

let cached: { key: string; client: Anthropic } | null = null
function client() {
  const key = getSettings().apiKey.trim()
  if (!key) throw new AiError('nokey', 'Tambahkan Claude API key di Pengaturan untuk fitur AI.')
  if (cached?.key !== key) {
    // Bring-your-own-key app: the key lives only on this device and is sent only to api.anthropic.com
    cached = { key, client: new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 2 }) }
  }
  return cached.client
}

export function hasKey() {
  return !!getSettings().apiKey.trim()
}

type Effort = 'low' | 'medium' | 'high'
type StreamParams = Parameters<Anthropic['beta']['messages']['stream']>[0]
type SystemParam = StreamParams['system']
type Msgs = StreamParams['messages']

interface RunOpts {
  system: SystemParam
  messages: Msgs
  effort?: Effort
  maxTokens?: number
  schema?: Record<string, unknown>
  onText?: (snapshot: string) => void
  signal?: AbortSignal
}

async function run(o: RunOpts): Promise<string> {
  const model = getSettings().model
  const params: StreamParams = {
    model,
    max_tokens: o.maxTokens ?? 16000,
    system: o.system,
    messages: o.messages,
    output_config: {
      effort: o.effort ?? 'medium',
      ...(o.schema ? { format: { type: 'json_schema' as const, schema: o.schema } } : {}),
    },
  }
  // Server-side refusal fallback (not offered for Haiku)
  if (model !== 'claude-haiku-5-5') {
    params.betas = ['server-side-fallback-2026-07-01']
    params.fallbacks = 'default'
  }
  try {
    const stream = client().beta.messages.stream(params, { signal: o.signal })
    if (o.onText) stream.on('text', (_delta, snapshot) => o.onText!(snapshot))
    const msg = await stream.finalMessage()
    if (msg.stop_reason === 'refusal') {
      throw new AiError('refusal', 'Lumi tidak bisa membantu untuk bagian ini.')
    }
    return msg.content
      .filter((b): b is Extract<typeof b, { type: 'text' }> => b.type === 'text')
      .map((b) => b.text)
      .join('')
  } catch (e) {
    throw toAiError(e)
  }
}

function toAiError(e: unknown): AiError {
  if (e instanceof AiError) return e
  if (e instanceof Anthropic.APIUserAbortError) return new AiError('aborted', 'Dibatalkan')
  if (e instanceof Anthropic.AuthenticationError) return new AiError('auth', 'API key tidak valid. Cek lagi di Pengaturan.')
  if (e instanceof Anthropic.PermissionDeniedError) return new AiError('auth', 'API key tidak punya akses ke model ini.')
  if (e instanceof Anthropic.RateLimitError) return new AiError('rate', 'Terlalu banyak permintaan. Tunggu sebentar ya.')
  if (e instanceof Anthropic.APIConnectionError) return new AiError('network', 'Tidak ada koneksi internet.')
  if (e instanceof Anthropic.APIError) return new AiError('other', e.message || 'Terjadi kesalahan pada AI.')
  return new AiError('other', e instanceof Error ? e.message : String(e))
}

function parseJson<T>(s: string): T {
  try {
    return JSON.parse(s) as T
  } catch {
    const m = s.match(/[[{][\s\S]*[\]}]/)
    if (m) return JSON.parse(m[0]) as T
    throw new AiError('other', 'Jawaban AI tidak bisa dibaca.')
  }
}

function hash(s: string) {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0
  return h.toString(36)
}

function profile() {
  const s = getSettings()
  return `Reader profile: native/target language = ${s.targetLang}; English level = CEFR ${s.englishLevel}.`
}

/* ------------------------------------------------------------------ */
/* Word lookup                                                         */
/* ------------------------------------------------------------------ */
export interface WordInfo {
  lemma: string
  ipa: string
  pos: string
  meaning: string
  simple_en: string
  nuance: string
  register: string
  example: string
  sentence_translation: string
}

const WORD_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['lemma', 'ipa', 'pos', 'meaning', 'simple_en', 'nuance', 'register', 'example', 'sentence_translation'],
  properties: {
    lemma: { type: 'string', description: 'dictionary form' },
    ipa: { type: 'string', description: 'IPA pronunciation, e.g. /ˈwɪs.fəl/' },
    pos: { type: 'string', description: 'part of speech, in the target language' },
    meaning: { type: 'string', description: 'meaning AS USED IN THIS SENTENCE, in the target language, max ~12 words' },
    simple_en: { type: 'string', description: 'very simple English explanation (A2 level)' },
    nuance: { type: 'string', description: 'connotation / feeling / why the author chose it, in the target language, 1 short sentence' },
    register: { type: 'string', enum: ['netral', 'formal', 'santai', 'slang', 'kuno', 'sastrawi', 'teknis', 'kasar', 'puitis'] },
    example: { type: 'string', description: 'a fresh short English example sentence using the word the same way' },
    sentence_translation: { type: 'string', description: 'the full original sentence translated into the target language, keeping its tone' },
  },
}

export async function lookupWord(word: string, sentence: string, book?: string, signal?: AbortSignal): Promise<WordInfo> {
  const key = `w:${getSettings().targetLang}:${word.toLowerCase()}:${hash(sentence)}`
  const hit = await Cache.get<WordInfo>(key)
  if (hit) return hit
  const out = await run({
    effort: 'low',
    maxTokens: 4000,
    schema: WORD_SCHEMA,
    signal,
    system:
      'You are Lumi, a warm reading companion inside an e-book app. You explain a single tapped word in the context of the exact sentence it appears in. Be precise about the in-context sense (not the most common dictionary sense). Write explanations in the reader\'s target language. ' +
      profile(),
    messages: [
      {
        role: 'user',
        content: `Book: ${book || 'unknown'}\nSentence: "${sentence}"\nTapped word: "${word}"`,
      },
    ],
  })
  const info = parseJson<WordInfo>(out)
  Cache.set(key, info)
  return info
}

/* ------------------------------------------------------------------ */
/* Passage translation ("Rasa Asli"), simplification, explanation      */
/* ------------------------------------------------------------------ */
export type TranslateStyle = 'rasa' | 'santai' | 'harfiah' | 'mudah'

const STYLE_GUIDE: Record<TranslateStyle, string> = {
  rasa: `Translate into {LANG} so it FEELS like the original: keep the author's voice, tone, rhythm, sentence music, humor, tension and emotional temperature. Match the register (archaic → klasik/formal; slangy → gaul; poetic → puitis). Replace idioms with natural {LANG} equivalents that carry the same feeling instead of translating word-for-word. Keep names, keep emphasis (italics as *...*), keep paragraph breaks. It must read like a beautifully published {LANG} edition, never like machine translation.`,
  santai: `Translate into casual, modern, conversational {LANG}, as if retelling it to a close friend — faithful in meaning and mood, but relaxed and very easy to follow.`,
  harfiah: `Translate into {LANG} closely and literally, keeping the original sentence structure where possible so a learner can map words to words. Put especially tricky phrases in [brackets] with the literal sense.`,
  mudah: `Rewrite this passage in simpler English for a CEFR {LEVEL} reader. Keep the same story, mood, voice and roughly the same length; use common words and shorter sentences, but do not make it childish. Do NOT translate it into another language.`,
}

export async function translatePassage(
  text: string,
  style: TranslateStyle,
  ctx: { book?: string; author?: string; before?: string },
  onText: (snapshot: string) => void,
  signal?: AbortSignal,
) {
  const s = getSettings()
  const guide = STYLE_GUIDE[style].replaceAll('{LANG}', s.targetLang).replaceAll('{LEVEL}', s.englishLevel)
  const key = `t:${style}:${s.targetLang}:${s.englishLevel}:${hash(text)}`
  const hit = await Cache.get<string>(key)
  if (hit) {
    onText(hit)
    return hit
  }
  const out = await run({
    effort: 'medium',
    signal,
    onText,
    system:
      `You are Lumi, a literary translator living inside an e-book reader. ${guide}\n\n` +
      `Output format — exactly this, nothing before it:\n<the translated/rewritten passage>\n\n~~~\n` +
      `Then 1–3 short bullet points ("- ") written in ${s.targetLang} called vibe notes: what was hard to carry over (puns, wordplay, cultural references, register, sound) and how you handled it. If nothing notable, write one bullet saying so.\n${profile()}`,
    messages: [
      {
        role: 'user',
        content: `${ctx.book ? `Book: ${ctx.book}${ctx.author ? ' by ' + ctx.author : ''}\n` : ''}${ctx.before ? `Preceding context (do not translate): "${ctx.before.slice(-600)}"\n\n` : ''}Passage:\n${text}`,
      },
    ],
  })
  Cache.set(key, out)
  return out
}

export async function explainPassage(text: string, ctx: { book?: string; before?: string }, onText: (s: string) => void, signal?: AbortSignal) {
  const s = getSettings()
  return run({
    effort: 'medium',
    signal,
    onText,
    system:
      `You are Lumi, a friendly reading tutor. Explain a difficult passage to the reader in ${s.targetLang}. Be concise and concrete, use short Markdown sections with bold labels and bullets:\n` +
      `**Intinya** (1–2 sentences of plain meaning), **Bedah kalimat** (break down hard structures/phrases), **Idiom & referensi** (only if present), **Nada & subteks** (what the author implies, the mood). Skip empty sections. Quote original words in *italics*. Adapt depth to the reader's level.\n${profile()}`,
    messages: [
      {
        role: 'user',
        content: `${ctx.book ? `Book: ${ctx.book}\n` : ''}${ctx.before ? `Context before: "${ctx.before.slice(-800)}"\n\n` : ''}Passage to explain:\n${text}`,
      },
    ],
  })
}

/** Batch paragraph translation for the parallel (bilingual) mode */
export async function translateBatch(paragraphs: string[], ctx: { book?: string; author?: string }, signal?: AbortSignal) {
  const s = getSettings()
  const style = s.translateStyle === 'harfiah' ? 'harfiah' : s.translateStyle === 'santai' ? 'santai' : 'rasa'
  const guide = STYLE_GUIDE[style].replaceAll('{LANG}', s.targetLang)
  const out = await run({
    effort: 'low',
    signal,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['translations'],
      properties: { translations: { type: 'array', items: { type: 'string' } } },
    },
    system: `You are Lumi, a literary translator in an e-book reader. ${guide}\nYou receive a JSON array of consecutive paragraphs. Return {"translations": [...]} with exactly one translation per paragraph, same order, same count.`,
    messages: [
      {
        role: 'user',
        content: `${ctx.book ? `Book: ${ctx.book}${ctx.author ? ' by ' + ctx.author : ''}\n` : ''}${JSON.stringify(paragraphs)}`,
      },
    ],
  })
  const r = parseJson<{ translations: string[] }>(out)
  return r.translations
}

/* ------------------------------------------------------------------ */
/* Companion: spoiler-safe chat about the book                         */
/* ------------------------------------------------------------------ */
export interface BookContext {
  title: string
  author: string
  text: string
  truncated: boolean
  chapterTitle: string
  currentChapterText: string
}

export async function askBook(
  ctx: BookContext,
  history: { role: 'user' | 'assistant'; content: string }[],
  onText: (s: string) => void,
  signal?: AbortSignal,
) {
  const s = getSettings()
  const system: SystemParam = [
    {
      type: 'text',
      text:
        `You are Lumi, a cheerful, sharp reading companion living inside an e-book app (a little blob character). You talk with ${s.name || 'the reader'} about the book they are reading, in ${s.targetLang} (switch only if they write in another language).\n\n` +
        `SPOILER SHIELD — the most important rule: the reader has only read the text provided below. Treat it as everything that exists. Even if you recognise the book from your training, NEVER reveal, hint at, or foreshadow anything that happens after the provided text. If asked about later events, playfully refuse ("Itu masih rahasia halaman berikutnya 🤐").\n\n` +
        `Style: warm, concise, insightful; use short paragraphs and Markdown bullets when listing; quote the text in *italics* when useful; no long preambles. ${profile()}`,
    },
    {
      type: 'text',
      text: `BOOK: "${ctx.title}" by ${ctx.author}\n${ctx.truncated ? '(Only the most recent part of what the reader has read is included; earlier parts were omitted for length.)\n' : ''}TEXT READ SO FAR (up to the reader's current position):\n<<<\n${ctx.text}\n>>>`,
      cache_control: { type: 'ephemeral' },
    },
  ]
  return run({
    effort: 'medium',
    maxTokens: 64000,
    signal,
    onText,
    system,
    messages: [
      ...history.slice(0, -1).map((m) => ({ role: m.role, content: m.content })),
      {
        role: 'user' as const,
        content: `(Reader is currently in: "${ctx.chapterTitle}")\n\n${history[history.length - 1].content}`,
      },
    ],
  })
}

export const QUICK_PROMPTS = [
  { id: 'recap', label: 'Sejauh ini…', emoji: '📖', prompt: 'Ringkas cerita sejauh yang sudah kubaca, sebagai teman yang mengingatkan: poin-poin penting, terakhir aku sampai di mana, dan suasananya. Maksimal 8 poin.' },
  { id: 'who', label: 'Siapa saja tokohnya?', emoji: '🧑‍🤝‍🧑', prompt: 'Buat daftar tokoh yang sudah muncul sejauh ini: nama, siapa dia (1 kalimat), dan hubungannya dengan tokoh lain. Urutkan dari yang paling penting.' },
  { id: 'chapter', label: 'Jelasin bab ini', emoji: '🔍', prompt: 'Jelaskan bab yang sedang kubaca: apa yang terjadi, kenapa penting, dan detail halus yang mungkin terlewat.' },
  { id: 'watch', label: 'Perhatikan apa?', emoji: '👀', prompt: 'Tanpa spoiler sama sekali: tema, simbol, atau pertanyaan apa yang sebaiknya kuperhatikan saat lanjut membaca?' },
  { id: 'words', label: 'Kata sulit di bab ini', emoji: '🧠', prompt: 'Pilih 6 kata/frasa bahasa Inggris paling menantang (tapi berguna) dari bab yang sedang kubaca. Untuk masing-masing: arti dalam konteks, dan kutipan kalimatnya.' },
]

/** 3 key takeaways after finishing a chapter */
export async function chapterCard(title: string, chapterText: string, book: string, signal?: AbortSignal) {
  const s = getSettings()
  const key = `cc:${s.targetLang}:${hash(book + title + chapterText.length)}`
  const hit = await Cache.get<string[]>(key)
  if (hit) return hit
  const out = await run({
    effort: 'low',
    signal,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['points'],
      properties: { points: { type: 'array', items: { type: 'string' } } },
    },
    system: `You write memory cards for readers. Give exactly 3 short, vivid takeaways (max 18 words each) of the chapter in ${s.targetLang}. Only use the chapter text — no outside knowledge, no foreshadowing.`,
    messages: [{ role: 'user', content: `Book: ${book}\nChapter: ${title}\n\n${chapterText.slice(0, 120000)}` }],
  })
  const pts = parseJson<{ points: string[] }>(out).points
  Cache.set(key, pts)
  return pts
}

export async function testKey() {
  await run({
    effort: 'low',
    maxTokens: 512,
    system: 'Reply with one short cheerful sentence in Indonesian.',
    messages: [{ role: 'user', content: 'Halo Lumi! Tes koneksi.' }],
  })
}

/* ------------------------------------------------------------------ */
/* Offline-ish fallback dictionary (free, English only)                */
/* ------------------------------------------------------------------ */
export async function freeDictionary(word: string): Promise<{ phonetic?: string; meanings: { pos: string; defs: string[] }[] } | null> {
  try {
    const r = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase())}`)
    if (!r.ok) return null
    const j = (await r.json()) as {
      phonetic?: string
      meanings: { partOfSpeech: string; definitions: { definition: string }[] }[]
    }[]
    const e = j[0]
    return {
      phonetic: e.phonetic,
      meanings: e.meanings.slice(0, 3).map((m) => ({ pos: m.partOfSpeech, defs: m.definitions.slice(0, 2).map((d) => d.definition) })),
    }
  } catch {
    return null
  }
}
