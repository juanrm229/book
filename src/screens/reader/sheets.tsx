import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BookmarkPlus, Copy, Heart, Lock, Send, Trash2, Volume2 } from 'lucide-react'
import {
  AiError,
  askBook,
  chapterCard,
  explainPassage,
  freeDictionary,
  hasKey,
  lookupWord,
  QUICK_PROMPTS,
  translatePassage,
  type BookContext,
  type TranslateStyle,
  type WordInfo,
} from '../../lib/ai'
import { Chats, Vocab, uid } from '../../lib/db'
import { getSettings, setSettings, useSettings, type ReaderFont, type ReaderTheme } from '../../lib/store'
import { newVocabFields } from '../../lib/srs'
import { speak, stopSpeaking } from '../../lib/tts'
import { SOUNDSCAPES, playSoundscape, setVolume, type Soundscape } from '../../lib/ambient'
import { tap } from '../../lib/native'
import { go } from '../../lib/router'
import { Md, Sheet, toast } from '../../components/ui'
import { Aura } from '../../components/Aura'
import { PHASE, usePhase } from '../../lib/phase'
import { Mascot, type MascotMood } from '../../components/Mascot'
import type { BookMeta, Chapter, ChatMessage, Highlight, HighlightColor, Position } from '../../lib/types'

/* ------------------------------------------------------------------ */
function NoKey() {
  return (
    <div className="nokey">
      <Mascot shape="mountain" color="#22B35E" mood="sweat" size={90} track={false} />
      <div>
        <b>Fitur ini butuh Claude API key</b>
        <p className="muted small">Key disimpan hanya di perangkatmu dan dikirim langsung ke Anthropic.</p>
        <button className="btn primary sm" onClick={() => go('settings')}>
          Atur sekarang
        </button>
      </div>
    </div>
  )
}

function Thinking({ label = 'Lumi lagi mikir…', mood = 'think' as MascotMood }) {
  return (
    <div className="thinking">
      <Mascot shape="blob" color="#FFD93B" mood={mood} size={64} track={false} />
      <span>{label}</span>
      <i className="dots">
        <b />
        <b />
        <b />
      </i>
    </div>
  )
}

function ErrorBox({ e }: { e: unknown }) {
  if (e instanceof AiError && e.kind === 'nokey') return <NoKey />
  const msg = e instanceof Error ? e.message : String(e)
  return (
    <div className="err-box">
      <Mascot shape="drop" color="#8EC9FF" mood="sad" size={56} track={false} />
      <span>{msg}</span>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Word sheet                                                          */
/* ------------------------------------------------------------------ */
const REGISTER_COLOR: Record<string, string> = {
  netral: '#E9E4FF',
  formal: '#8EC9FF',
  santai: '#C6F432',
  slang: '#FF5DB1',
  kuno: '#E8C48C',
  sastrawi: '#C9B6FF',
  teknis: '#BFD9FF',
  kasar: '#FF8A73',
  puitis: '#F7A8D8',
}

export function WordSheet({ open, onClose, word, sentence, book }: { open: boolean; onClose: () => void; word: string; sentence: string; book: BookMeta }) {
  const [info, setInfo] = useState<WordInfo | null>(null)
  const [dict, setDict] = useState<Awaited<ReturnType<typeof freeDictionary>>>(null)
  const [err, setErr] = useState<unknown>(null)
  const [saved, setSaved] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open || !word) return
    setInfo(null)
    setDict(null)
    setErr(null)
    setSaved(false)
    const ac = new AbortController()
    setLoading(true)
    const p = hasKey()
      ? lookupWord(word, sentence, `${book.title} — ${book.author}`, ac.signal).then(setInfo)
      : freeDictionary(word).then((d) => {
          setDict(d)
          if (!d) setErr(new AiError('nokey', ''))
        })
    p.catch((e) => !(e instanceof AiError && e.kind === 'aborted') && setErr(e)).finally(() => setLoading(false))
    return () => ac.abort()
  }, [open, word, sentence, book.title, book.author])

  const save = async () => {
    tap('medium')
    await Vocab.put({
      id: uid(),
      word,
      lemma: info?.lemma || word.toLowerCase(),
      meaning: info?.meaning || dict?.meanings[0]?.defs[0] || '',
      simple: info?.simple_en,
      ipa: info?.ipa || dict?.phonetic,
      pos: info?.pos || dict?.meanings[0]?.pos,
      nuance: info?.nuance,
      sentence,
      bookId: book.id,
      bookTitle: book.title,
      createdAt: Date.now(),
      ...newVocabFields(),
    })
    setSaved(true)
    toast('Disimpan ke Kosakata', '💛')
  }

  return (
    <Sheet open={open} onClose={onClose} tone="reader" className="word-sheet">
      <div className="word-head">
        <div>
          <h2 className="word-title">{info?.lemma || word}</h2>
          <div className="word-sub">
            {(info?.ipa || dict?.phonetic) && <span className="ipa">{info?.ipa || dict?.phonetic}</span>}
            {info?.pos && <span className="pos">{info.pos}</span>}
            {info?.register && info.register !== 'netral' && (
              <span className="reg" style={{ background: REGISTER_COLOR[info.register] || '#eee' }}>
                {info.register}
              </span>
            )}
          </div>
        </div>
        <button className="round-btn light" onClick={() => speak(info?.lemma || word, { lang: 'en-US', rate: 0.9 }).catch(() => {})} aria-label="Ucapkan">
          <Volume2 size={20} />
        </button>
      </div>

      {loading && <Thinking />}
      {!!err && <ErrorBox e={err} />}

      {info && (
        <div className="word-body">
          <p className="word-meaning">{info.meaning}</p>
          <p className="word-simple">
            <span className="tag">Simple English</span> {info.simple_en}
          </p>
          {info.nuance && (
            <p className="word-nuance">
              <span className="tag pink">Rasa kata</span> {info.nuance}
            </p>
          )}
          <blockquote className="word-sentence">
            <p>{highlightWord(sentence, word)}</p>
            <p className="tr">{info.sentence_translation}</p>
          </blockquote>
          <p className="word-example">
            <span className="tag yellow">Contoh</span> <em>{info.example}</em>
          </p>
        </div>
      )}
      {dict && !info && (
        <div className="word-body">
          {dict.meanings.map((m, i) => (
            <div key={i}>
              <span className="pos">{m.pos}</span>
              <ul>
                {m.defs.map((d, j) => (
                  <li key={j}>{d}</li>
                ))}
              </ul>
            </div>
          ))}
          <p className="tiny muted">Kamus gratis (Inggris). Tambah API key untuk arti dalam konteks + terjemahan.</p>
        </div>
      )}
      {(info || dict) && (
        <button className={`btn primary wide ${saved ? 'done' : ''}`} onClick={save} disabled={saved}>
          <Heart size={18} fill={saved ? 'currentColor' : 'none'} /> {saved ? 'Tersimpan!' : 'Simpan ke Kosakata'}
        </button>
      )}
    </Sheet>
  )
}

function highlightWord(sentence: string, word: string) {
  const i = sentence.toLowerCase().indexOf(word.toLowerCase())
  if (i < 0) return sentence
  return (
    <>
      {sentence.slice(0, i)}
      <mark>{sentence.slice(i, i + word.length)}</mark>
      {sentence.slice(i + word.length)}
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Translate / simplify / explain                                      */
/* ------------------------------------------------------------------ */
type Mode = TranslateStyle | 'jelas'
const MODES: { id: Mode; label: string }[] = [
  { id: 'rasa', label: 'Rasa Asli' },
  { id: 'mudah', label: 'Inggris Mudah' },
  { id: 'jelas', label: 'Jelasin' },
  { id: 'santai', label: 'Santai' },
  { id: 'harfiah', label: 'Harfiah' },
]

export function TranslateSheet({
  open,
  onClose,
  text,
  before,
  book,
  initial = 'rasa',
  onSaveNote,
}: {
  open: boolean
  onClose: () => void
  text: string
  before?: string
  book: BookMeta
  initial?: Mode
  onSaveNote?: (note: string) => void
}) {
  const [mode, setMode] = useState<Mode>(initial)
  const [out, setOut] = useState('')
  const [err, setErr] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [ease, setEase] = useState(0)

  useEffect(() => {
    if (open) setMode(initial)
  }, [open, initial])

  useEffect(() => {
    if (!open || !text) return
    setOut('')
    setErr(null)
    setBusy(true)
    const ac = new AbortController()
    const ctx = { book: book.title, author: book.author, before }
    const p = mode === 'jelas' ? explainPassage(text, ctx, setOut, ac.signal) : translatePassage(text, mode, ctx, setOut, ac.signal)
    p.catch((e) => !(e instanceof AiError && e.kind === 'aborted') && setErr(e)).finally(() => setBusy(false))
    return () => ac.abort()
  }, [open, text, mode, before, book.title, book.author])

  const [main, notes] = mode === 'jelas' ? [out, ''] : out.split(/\n~~~\n?/)
  const easeModes: Mode[] = ['harfiah', 'mudah', 'rasa']

  return (
    <Sheet open={open} onClose={onClose} tone="reader" className="tr-sheet">
      <div className="tr-tabs">
        {MODES.map((m) => (
          <button key={m.id} className={`tab ${mode === m.id ? 'on' : ''}`} onClick={() => (tap(), setMode(m.id))}>
            {m.label}
          </button>
        ))}
      </div>
      <div className="tr-original">
        <p>{text.length > 700 ? text.slice(0, 700) + '…' : text}</p>
      </div>
      {mode !== 'jelas' && (
        <div className="ease-slider">
          <span>Asli</span>
          <input
            type="range"
            min={0}
            max={2}
            step={1}
            value={ease}
            onChange={(e) => {
              const v = Number(e.target.value)
              setEase(v)
              tap()
              setMode(easeModes[v])
            }}
          />
          <span>{getSettings().targetLang.replace('Bahasa ', '')}</span>
        </div>
      )}
      <div className="tr-out">
        {!out && busy && <Thinking label={mode === 'jelas' ? 'Lumi membedah kalimat…' : 'Lumi meresapi rasanya…'} />}
        {!!err && <ErrorBox e={err} />}
        {main && (mode === 'jelas' ? <Md text={main} /> : <div className="tr-text">{main.split(/\n\n+/).map((p, i) => <p key={i}>{p}</p>)}</div>)}
        {notes && (
          <div className="vibe-notes">
            <b>✨ Catatan rasa</b>
            <Md text={notes} />
          </div>
        )}
      </div>
      {out && !busy && (
        <div className="row gap-s">
          <button
            className="btn sm"
            onClick={() => {
              navigator.clipboard?.writeText(main.trim())
              toast('Disalin', '📋')
            }}
          >
            <Copy size={16} /> Salin
          </button>
          {onSaveNote && (
            <button
              className="btn sm"
              onClick={() => {
                onSaveNote(main.trim())
                toast('Disimpan sebagai catatan', '📝')
                onClose()
              }}
            >
              <BookmarkPlus size={16} /> Jadikan catatan
            </button>
          )}
        </div>
      )}
    </Sheet>
  )
}

/* ------------------------------------------------------------------ */
/* Companion chat                                                      */
/* ------------------------------------------------------------------ */
export function CompanionSheet({ open, onClose, book, getContext, preset }: { open: boolean; onClose: () => void; book: BookMeta; getContext: () => BookContext; preset?: string }) {
  const [msgs, setMsgs] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const ac = useRef<AbortController | null>(null)
  const s = useSettings()

  useEffect(() => {
    if (!open) return
    Chats.get(book.id).then((t) => setMsgs(t?.messages || []))
  }, [open, book.id])

  useEffect(() => {
    if (open && preset) send(preset)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, preset])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [msgs])

  useEffect(() => () => ac.current?.abort(), [])

  const send = async (text: string) => {
    if (!text.trim() || busy) return
    setErr(null)
    tap()
    const base = (await Chats.get(book.id))?.messages || msgs
    const next: ChatMessage[] = [...base, { role: 'user', content: text.trim(), at: Date.now() }]
    setMsgs([...next, { role: 'assistant', content: '', at: Date.now() }])
    setInput('')
    setBusy(true)
    ac.current = new AbortController()
    try {
      const ctx = getContext()
      const reply = await askBook(
        ctx,
        next.slice(-16).map((m) => ({ role: m.role, content: m.content })),
        (snap) => setMsgs([...next, { role: 'assistant', content: snap, at: Date.now() }]),
        ac.current.signal,
      )
      const final = [...next, { role: 'assistant' as const, content: reply, at: Date.now() }]
      setMsgs(final)
      await Chats.put({ bookId: book.id, messages: final })
    } catch (e) {
      setMsgs(next)
      if (!(e instanceof AiError && e.kind === 'aborted')) setErr(e)
      await Chats.put({ bookId: book.id, messages: next })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} tone="reader" className="chat-sheet" full>
      <div className="chat-head">
        <Mascot shape="cloud" color="#F05A28" mood={busy ? 'think' : 'happy'} size={64} />
        <div>
          <b>Tanya Lumi</b>
          <small>
            <Lock size={12} /> Anti-spoiler: Lumi cuma tahu sampai halaman ini
          </small>
        </div>
        {msgs.length > 0 && (
          <button
            className="icon-btn"
            onClick={async () => {
              setMsgs([])
              await Chats.put({ bookId: book.id, messages: [] })
            }}
            aria-label="Hapus obrolan"
          >
            <Trash2 size={18} />
          </button>
        )}
      </div>
      <div className="chat-list" ref={listRef}>
        {!msgs.length && (
          <div className="chat-empty">
            <p>
              Hai{s.name ? ` ${s.name}` : ''}! Mau ngobrolin <b>{book.title}</b>? Pilih salah satu atau tanya bebas.
            </p>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            {m.role === 'assistant' ? m.content ? <Md text={m.content} /> : <Thinking label="Lumi lagi baca ulang…" /> : <p>{m.content}</p>}
          </div>
        ))}
        {!!err && <ErrorBox e={err} />}
      </div>
      <div className="quick-row">
        {QUICK_PROMPTS.map((q) => (
          <button key={q.id} className="chip" disabled={busy} onClick={() => send(q.prompt)}>
            {q.emoji} {q.label}
          </button>
        ))}
      </div>
      <form
        className="chat-input"
        onSubmit={(e) => {
          e.preventDefault()
          send(input)
        }}
      >
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Kenapa dia melakukan itu?" />
        <button className="send" disabled={busy || !input.trim()} aria-label="Kirim">
          <Send size={20} />
        </button>
      </form>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ */
/* Appearance                                                          */
/* ------------------------------------------------------------------ */
const THEMES: { id: ReaderTheme; label: string; bg: string; fg: string }[] = [
  { id: 'paper', label: 'Kertas', bg: '#FBF5E9', fg: '#2A2420' },
  { id: 'white', label: 'Putih', bg: '#FFFFFF', fg: '#1A1A1A' },
  { id: 'sepia', label: 'Sepia', bg: '#F1E3C8', fg: '#4A3826' },
  { id: 'sage', label: 'Sage', bg: '#DCE8D9', fg: '#22322A' },
  { id: 'lilac', label: 'Lilac', bg: '#ECE6FF', fg: '#2B2240' },
  { id: 'night', label: 'Malam', bg: '#121212', fg: '#D9D3C7' },
]
const FONTS: { id: ReaderFont; label: string; css: string }[] = [
  { id: 'literata', label: 'Literata', css: "'Literata Variable', Georgia, serif" },
  { id: 'system-serif', label: 'Klasik', css: "Georgia, 'Times New Roman', serif" },
  { id: 'inter', label: 'Inter', css: "'Inter Variable', system-ui, sans-serif" },
  { id: 'bricolage', label: 'Bricolage', css: "'Bricolage Grotesque Variable', system-ui, sans-serif" },
]
export const FONT_CSS = Object.fromEntries(FONTS.map((f) => [f.id, f.css])) as Record<ReaderFont, string>

export function AppearanceSheet({ open, onClose, isPdf, pdfOriginal, setPdfOriginal }: { open: boolean; onClose: () => void; isPdf: boolean; pdfOriginal: boolean; setPdfOriginal: (v: boolean) => void }) {
  const s = useSettings()
  return (
    <Sheet open={open} onClose={onClose} title="Tampilan" tone="reader">
      <div className="stack">
        <div className="theme-row">
          {THEMES.map((t) => (
            <button key={t.id} className={`theme-sw ${s.theme === t.id ? 'on' : ''}`} style={{ background: t.bg, color: t.fg }} onClick={() => (tap(), setSettings({ theme: t.id }))}>
              Aa
              <small>{t.label}</small>
            </button>
          ))}
        </div>
        <div className="font-row">
          {FONTS.map((f) => (
            <button key={f.id} className={`font-btn ${s.font === f.id ? 'on' : ''}`} style={{ fontFamily: f.css }} onClick={() => (tap(), setSettings({ font: f.id }))}>
              {f.label}
            </button>
          ))}
        </div>
        <label className="slider-row">
          <span className="sm-a">A</span>
          <input type="range" min={14} max={30} value={s.fontSize} onChange={(e) => setSettings({ fontSize: Number(e.target.value) })} />
          <span className="lg-a">A</span>
        </label>
        <label className="slider-row">
          <span>Spasi</span>
          <input type="range" min={1.3} max={2.1} step={0.05} value={s.lineHeight} onChange={(e) => setSettings({ lineHeight: Number(e.target.value) })} />
        </label>
        <label className="slider-row">
          <span>Margin</span>
          <input type="range" min={10} max={56} value={s.margin} onChange={(e) => setSettings({ margin: Number(e.target.value) })} />
        </label>
        <div className="toggle-grid">
          <Toggle label="Mode halaman" sub="Geser seperti buku" on={s.paged} set={(v) => setSettings({ paged: v })} />
          <Toggle label="Rata kiri-kanan" on={s.justify} set={(v) => setSettings({ justify: v })} />
          <Toggle label="Tap kata = arti" sub="Ketuk kata untuk kamus" on={s.tapToDefine} set={(v) => setSettings({ tapToDefine: v })} />
          <Toggle label="Radar kalimat sulit ✦" sub="Tandai paragraf di atas levelmu" on={s.hardRadar} set={(v) => setSettings({ hardRadar: v })} />
          {isPdf && <Toggle label="Tata letak asli PDF" sub="Untuk gambar & tabel" on={pdfOriginal} set={setPdfOriginal} />}
        </div>
      </div>
    </Sheet>
  )
}

export function Toggle({ label, sub, on, set }: { label: string; sub?: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <button className={`toggle ${on ? 'on' : ''}`} onClick={() => (tap(), set(!on))}>
      <div>
        <b>{label}</b>
        {sub && <small>{sub}</small>}
      </div>
      <i />
    </button>
  )
}

/* ------------------------------------------------------------------ */
/* Table of contents / bookmarks / highlights                          */
/* ------------------------------------------------------------------ */
export function TocSheet({
  open,
  onClose,
  chapters,
  current,
  book,
  highlights,
  onGo,
  onAddBookmark,
  onRemoveBookmark,
}: {
  open: boolean
  onClose: () => void
  chapters: Chapter[]
  current: number
  book: BookMeta
  highlights: Highlight[]
  onGo: (p: Partial<Position> & { chapter: number; hl?: string }) => void
  onAddBookmark: () => void
  onRemoveBookmark: (id: string) => void
}) {
  const [tab, setTab] = useState<'toc' | 'marks' | 'hl'>('toc')
  const total = chapters.reduce((s, c) => s + c.chars, 0) || 1
  let acc = 0
  return (
    <Sheet open={open} onClose={onClose} tone="reader" full>
      <div className="tr-tabs">
        <button className={`tab ${tab === 'toc' ? 'on' : ''}`} onClick={() => setTab('toc')}>
          Daftar isi
        </button>
        <button className={`tab ${tab === 'marks' ? 'on' : ''}`} onClick={() => setTab('marks')}>
          Penanda ({book.bookmarks.length})
        </button>
        <button className={`tab ${tab === 'hl' ? 'on' : ''}`} onClick={() => setTab('hl')}>
          Highlight ({highlights.length})
        </button>
      </div>
      {tab === 'toc' && (
        <ol className="toc">
          {chapters.map((c, i) => {
            const start = acc / total
            acc += c.chars
            return (
              <li key={i} className={i === current ? 'on' : i < current ? 'read' : ''}>
                <button onClick={() => onGo({ chapter: i, pi: 0 })}>
                  <span className="toc-n">{i + 1}</span>
                  <span className="toc-t">{c.title}</span>
                  <span className="toc-p">{Math.round(start * 100)}%</span>
                </button>
              </li>
            )
          })}
        </ol>
      )}
      {tab === 'marks' && (
        <div className="stack">
          <button className="btn primary" onClick={onAddBookmark}>
            <BookmarkPlus size={18} /> Tandai halaman ini
          </button>
          {book.bookmarks.map((b) => (
            <div key={b.id} className="list-row">
              <button className="grow" onClick={() => onGo(b.position)}>
                <b>{chapters[b.position.chapter]?.title}</b>
                <small>{b.label}</small>
              </button>
              <button className="icon-btn" onClick={() => onRemoveBookmark(b.id)} aria-label="Hapus">
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
      {tab === 'hl' && (
        <div className="hl-list">
          {highlights.length === 0 && <p className="muted">Pilih teks lalu ketuk warna untuk menyorot.</p>}
          {[...highlights]
            .sort((a, b) => a.chapter - b.chapter || a.start - b.start)
            .map((h) => (
              <button key={h.id} className={`hl-card hl-${h.color}`} onClick={() => onGo({ chapter: h.chapter, hl: h.id })}>
                <small>{chapters[h.chapter]?.title}</small>
                <q>{h.text}</q>
                {h.note && <p className="hl-note">✎ {h.note}</p>}
              </button>
            ))}
        </div>
      )}
    </Sheet>
  )
}

/* ------------------------------------------------------------------ */
/* Search inside the book                                              */
/* ------------------------------------------------------------------ */
export function SearchSheet({ open, onClose, chapters, onGo }: { open: boolean; onClose: () => void; chapters: Chapter[]; onGo: (chapter: number, offset: number, len: number) => void }) {
  const [q, setQ] = useState('')
  const texts = useRef<string[] | null>(null)
  const [results, setResults] = useState<{ ch: number; off: number; snip: string }[]>([])
  useEffect(() => {
    if (!open || texts.current) return
    texts.current = chapters.map((c) => {
      const d = new DOMParser().parseFromString(c.html, 'text/html')
      return d.body.textContent || ''
    })
  }, [open, chapters])
  useEffect(() => {
    const t = setTimeout(() => {
      if (!texts.current || q.trim().length < 2) return setResults([])
      const needle = q.toLowerCase()
      const out: { ch: number; off: number; snip: string }[] = []
      texts.current.forEach((t, ch) => {
        const low = t.toLowerCase()
        let i = low.indexOf(needle)
        while (i >= 0 && out.length < 150) {
          out.push({ ch, off: i, snip: '…' + t.slice(Math.max(0, i - 50), i + needle.length + 70).replace(/\s+/g, ' ') + '…' })
          i = low.indexOf(needle, i + needle.length)
        }
      })
      setResults(out)
    }, 200)
    return () => clearTimeout(t)
  }, [q])
  return (
    <Sheet open={open} onClose={onClose} tone="reader" full>
      <input className="search-input" autoFocus placeholder="Cari di buku ini…" value={q} onChange={(e) => setQ(e.target.value)} />
      <p className="tiny muted">{q.length >= 2 ? `${results.length}${results.length >= 150 ? '+' : ''} hasil` : 'Ketik minimal 2 huruf'}</p>
      <div className="search-results">
        {results.map((r, i) => (
          <button key={i} className="search-hit" onClick={() => onGo(r.ch, r.off, q.length)}>
            <small>{chapters[r.ch].title}</small>
            <span>{r.snip}</span>
          </button>
        ))}
      </div>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ */
/* Ambient soundscapes                                                 */
/* ------------------------------------------------------------------ */
export function AmbientSheet({ open, onClose, current, setCurrent }: { open: boolean; onClose: () => void; current: Soundscape; setCurrent: (s: Soundscape) => void }) {
  const [vol, setVol] = useState(0.5)
  return (
    <Sheet open={open} onClose={onClose} title="Suasana" tone="reader">
      <div className="ambient-grid">
        {SOUNDSCAPES.map((sc) => (
          <button
            key={sc.id}
            className={`ambient-btn ${current === sc.id ? 'on' : ''}`}
            onClick={() => {
              tap()
              playSoundscape(sc.id, vol)
              setCurrent(sc.id)
            }}
          >
            <span className="amb-emoji">{sc.emoji}</span>
            {sc.label}
          </button>
        ))}
      </div>
      <label className="slider-row">
        <span>Volume</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={vol}
          onChange={(e) => {
            setVol(Number(e.target.value))
            setVolume(Number(e.target.value))
          }}
        />
      </label>
      <p className="tiny muted">Suara dibuat langsung oleh perangkatmu — tanpa internet.</p>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ */
/* Highlight edit                                                      */
/* ------------------------------------------------------------------ */
export const HL_COLORS: HighlightColor[] = ['yellow', 'pink', 'green', 'blue', 'purple']

export function HighlightSheet({ open, onClose, h, onSave, onDelete }: { open: boolean; onClose: () => void; h: Highlight | null; onSave: (h: Highlight) => void; onDelete: (id: string) => void }) {
  const [note, setNote] = useState('')
  const [color, setColor] = useState<HighlightColor>('yellow')
  useEffect(() => {
    if (h) {
      setNote(h.note || '')
      setColor(h.color)
    }
  }, [h])
  if (!h) return null
  return (
    <Sheet open={open} onClose={onClose} title="Highlight" tone="reader">
      <div className="stack">
        <blockquote className={`hl-card hl-${color}`}>
          <q>{h.text}</q>
        </blockquote>
        <div className="emoji-row">
          {HL_COLORS.map((c) => (
            <button key={c} className={`color-dot hlc-${c} ${color === c ? 'on' : ''}`} onClick={() => setColor(c)} aria-label={c} />
          ))}
        </div>
        <textarea className="field" rows={4} placeholder="Tulis catatan…" value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="row gap-s">
          <button className="btn danger" onClick={() => onDelete(h.id)}>
            <Trash2 size={16} /> Hapus
          </button>
          <button className="btn primary grow" onClick={() => onSave({ ...h, note: note.trim() || undefined, color })}>
            Simpan
          </button>
        </div>
      </div>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ */
/* Chapter end celebration                                             */
/* ------------------------------------------------------------------ */
export function ChapterEnd({
  open,
  title,
  nextTitle,
  isLast,
  chapterText,
  book,
  minutesToday,
  goal,
  onNext,
  onClose,
}: {
  open: boolean
  title: string
  nextTitle?: string
  isLast: boolean
  chapterText: () => string
  book: BookMeta
  minutesToday: number
  goal: number
  onNext: () => void
  onClose: () => void
}) {
  const [points, setPoints] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  useEffect(() => {
    if (!open) {
      setPoints(null)
      setErr(null)
    }
  }, [open])
  useEffect(() => {
    if (!open) return
    const h = (e: Event) => {
      e.preventDefault()
      onClose()
    }
    window.addEventListener('lumi:back', h)
    return () => window.removeEventListener('lumi:back', h)
  }, [open, onClose])
  if (!open) return null
  const goalMet = minutesToday >= goal
  return (
    <div className={`chapter-end ${isLast ? 'is-last' : ''}`}>
      <button className="ce-close" onClick={onClose} aria-label="Tutup">
        ×
      </button>
      <div className="ce-mascot">
        <CeAura>
          <Mascot flat shape={isLast ? 'drop' : 'blob'} color="#FFF4E8" mood="star" size={92} shadow={false} />
        </CeAura>
      </div>
      <small className="eyebrow">{isLast ? 'Tamat' : 'Satu bab lagi terlewati'}</small>
      <h1 className="ce-h">{isLast ? 'Buku selesai.' : 'Bab selesai.'}</h1>
      <p className="ce-sub">{isLast ? `Kamu menamatkan “${book.title}”. Biarkan ceritanya mengendap sebentar.` : title}</p>
      <div className="ce-stats">
        <span>
          <b>{Math.round(minutesToday)}</b> mnt hari ini
        </span>
        <span>{goalMet ? 'Target hari ini tercapai' : `${Math.max(0, Math.round(goal - minutesToday))} mnt lagi ke target`}</span>
      </div>
      {!isLast && (
        <div className="ce-card">
          {!points && !busy && !err && (
            <button
              className="btn sm"
              onClick={() => {
                setBusy(true)
                chapterCard(title, chapterText(), book.title)
                  .then(setPoints)
                  .catch(setErr)
                  .finally(() => setBusy(false))
              }}
            >
              ✦ Buat kartu ingatan bab ini
            </button>
          )}
          {busy && <Thinking label="Merangkum bab…" />}
          {!!err && <ErrorBox e={err} />}
          {points && (
            <ol className="ce-points">
              {points.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ol>
          )}
        </div>
      )}
      <button className="pill-btn big" onClick={onNext}>
        {isLast ? 'Kembali ke detail buku' : `Lanjut: ${nextTitle?.slice(0, 32) || 'bab berikutnya'}`}
      </button>
    </div>
  )
}

export { stopSpeaking }

function CeAura({ children }: { children: ReactNode }) {
  const P = PHASE[usePhase()]
  return (
    <Aura colors={P.aura} size={220} energy={0.45} line="rgba(255,255,255,.7)">
      {children}
    </Aura>
  )
}
