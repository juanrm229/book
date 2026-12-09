import { useState } from 'react'
import { ArrowLeft, BookOpen, Check, Headphones, Highlighter, MoreHorizontal, Trash2 } from 'lucide-react'
import { Books, Collections, Highlights, Sessions } from '../lib/db'
import { blobUrl, useLive } from '../lib/store'
import { back, go } from '../lib/router'
import { isLight, shade } from '../lib/color'
import { averageWpm, fmtDuration, minutesFor } from '../lib/stats'
import { difficultyLabel } from '../lib/readability'
import { tap } from '../lib/native'
import { Book3D } from '../components/Book3D'
import { Mascot, shapeFor } from '../components/Mascot'
import { Sheet, toast } from '../components/ui'
import type { BookStatus } from '../lib/types'

const STATUS: { v: BookStatus; label: string }[] = [
  { v: 'reading', label: 'Sedang dibaca' },
  { v: 'next', label: 'Baca nanti' },
  { v: 'finished', label: 'Selesai' },
]

export default function BookDetail({ id }: { id: string }) {
  const book = useLive(() => Books.get(id), ['books'], [id])
  const highlights = useLive(() => Highlights.forBook(id), ['highlights'], [id]) || []
  const sessions = useLive(() => Sessions.all(), ['sessions']) || []
  const cols = useLive(() => Collections.all(), ['collections']) || []
  const [opening, setOpening] = useState(false)
  const [menu, setMenu] = useState(false)

  if (!book) {
    return (
      <div className="screen center">
        <Mascot shape="blob" color="#C9B6FF" mood="think" size={120} />
      </div>
    )
  }

  const light = isLight(book.color)
  const fg = light ? '#141414' : '#fff'
  const wpm = averageWpm(sessions)
  const total = minutesFor(book.totalChars, wpm)
  const left = minutesFor((1 - book.progress) * book.totalChars, wpm)
  const diff = difficultyLabel(book.difficulty)
  const coverUrl = blobUrl(book.cover)

  const open = (listen = false) => {
    tap('medium')
    setOpening(true)
    setTimeout(() => go(`read/${book.id}${listen ? '?listen' : ''}`), 650)
  }

  return (
    <div className="screen detail" style={{ ['--bc' as string]: book.color, ['--fg' as string]: fg }}>
      <section className="detail-hero" style={{ background: book.color, color: fg }}>
        {coverUrl && <div className="detail-bg" style={{ backgroundImage: `url(${coverUrl})` }} />}
        <header className="topbar">
          <button className="round-btn glass" onClick={() => back('library')} aria-label="Kembali">
            <ArrowLeft size={22} />
          </button>
          <button className="round-btn glass" onClick={() => setMenu(true)} aria-label="Menu">
            <MoreHorizontal size={22} />
          </button>
        </header>
        <div className="detail-book">
          <Book3D book={book} width={176} open={opening} />
        </div>
        <p className="drag-hint">← geser untuk memutar →</p>
      </section>

      <section className="detail-body">
        <h1 className="display detail-title">{book.title}</h1>
        <p className="muted">{book.author}</p>

        <div className="detail-actions">
          <button className="pill-btn big" onClick={() => open(false)}>
            <span className="pill-icon">
              <BookOpen size={22} />
            </span>
            {book.progress > 0.001 ? 'Lanjut baca' : 'Mulai baca'}
          </button>
          {!book.isComic && (
            <button className="pill-btn ghost" onClick={() => open(true)} aria-label="Dengarkan">
              <Headphones size={22} />
            </button>
          )}
        </div>

        <div className="facts">
          <div className="fact" style={{ background: shade(book.color, 0.35) }}>
            <b>{Math.round(book.progress * 100)}%</b>
            <small>{book.progress > 0 ? `±${fmtDuration(left)} lagi` : 'belum mulai'}</small>
          </div>
          <div className="fact" style={{ background: '#FFD93B' }}>
            <b>{fmtDuration(total)}</b>
            <small>estimasi total</small>
          </div>
          <div className="fact diff" style={{ background: ['#C6F432', '#8EC9FF', '#FF8A73', '#FF5DB1'][diff.level] }}>
            <div className="fact-mascot">
              <Mascot shape={shapeFor(book.id)} color="#fff" mood={(['happy', 'calm', 'think', 'sweat'] as const)[diff.level]} size={42} track={false} shadow={false} bounce={false} />
            </div>
            <b>{diff.label}</b>
            <small>{book.difficulty ? `level ${book.difficulty}` : 'tingkat bahasa'}</small>
          </div>
        </div>

        <div className="meta-row">
          <span>{book.format.toUpperCase()}</span>
          <span>{book.chapterCount} bab</span>
          <span>{Math.round(book.totalChars / 5.7 / 1000)}rb kata</span>
          {book.timeSpent > 60 && <span>dibaca {fmtDuration(book.timeSpent / 60)}</span>}
        </div>

        <h3 className="sec-title">Status</h3>
        <div className="chips-row">
          {STATUS.map((s) => (
            <button
              key={s.v}
              className={`chip ${book.status === s.v || (s.v === 'next' && book.status === 'new') ? 'active' : ''}`}
              onClick={() => {
                tap()
                Books.patch(book.id, { status: s.v, ...(s.v === 'finished' ? { finishedAt: Date.now(), progress: 1 } : {}) })
              }}
            >
              {s.v === book.status && <Check size={16} />} {s.label}
            </button>
          ))}
        </div>

        {cols.length > 0 && (
          <>
            <h3 className="sec-title">Koleksi</h3>
            <div className="chips-row">
              {cols.map((c) => {
                const on = book.collectionIds.includes(c.id)
                return (
                  <button
                    key={c.id}
                    className={`chip ${on ? 'active' : ''}`}
                    style={on ? { background: c.color, color: isLight(c.color) ? '#141414' : '#fff' } : undefined}
                    onClick={() => {
                      tap()
                      Books.patch(book.id, { collectionIds: on ? book.collectionIds.filter((x) => x !== c.id) : [...book.collectionIds, c.id] })
                    }}
                  >
                    {c.emoji} {c.name}
                  </button>
                )
              })}
            </div>
          </>
        )}

        {highlights.length > 0 && (
          <>
            <h3 className="sec-title">
              <Highlighter size={18} /> Highlight & catatan ({highlights.length})
            </h3>
            <div className="hl-list">
              {highlights
                .sort((a, b) => a.chapter - b.chapter || a.start - b.start)
                .map((h) => (
                  <button key={h.id} className={`hl-card hl-${h.color}`} onClick={() => go(`read/${book.id}?hl=${h.id}`)}>
                    <q>{h.text}</q>
                    {h.note && <p className="hl-note">✎ {h.note}</p>}
                  </button>
                ))}
            </div>
            <button className="link" onClick={() => exportHighlights(book.title, book.author, highlights)}>
              Ekspor ke Markdown
            </button>
          </>
        )}
      </section>

      <Sheet open={menu} onClose={() => setMenu(false)} title="Opsi buku">
        <div className="stack">
          <button className="list-row" onClick={() => exportHighlights(book.title, book.author, highlights)}>
            <Highlighter size={20} /> Ekspor highlight (.md)
          </button>
          <button
            className="list-row danger"
            onClick={async () => {
              if (!confirm(`Hapus "${book.title}" dari rak? Highlight & progres ikut terhapus.`)) return
              await Books.remove(book.id)
              setMenu(false)
              toast('Buku dihapus', '🗑️')
              go('library', { replace: true })
            }}
          >
            <Trash2 size={20} /> Hapus buku
          </button>
        </div>
      </Sheet>
    </div>
  )
}

function exportHighlights(title: string, author: string, hs: { text: string; note?: string; chapter: number }[]) {
  const md = `# ${title}\n_${author}_\n\n` + hs.map((h) => `> ${h.text.replace(/\n/g, ' ')}\n${h.note ? `\n${h.note}\n` : ''}`).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }))
  a.download = `${title.replace(/[^\w\s-]/g, '').trim() || 'highlights'}.md`
  a.click()
  toast('Highlight diekspor', '📝')
}
