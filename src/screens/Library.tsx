import { useMemo, useState } from 'react'
import { MoreHorizontal, Plus, Search } from 'lucide-react'
import { Books, Collections, uid } from '../lib/db'
import { useLive } from '../lib/store'
import { go } from '../lib/router'
import { BLOCK_COLORS } from '../lib/color'
import { Cover } from '../components/Book3D'
import { Chip, Sheet, toast } from '../components/ui'
import { useLumi } from '../lib/phase'
import { Mascot } from '../components/Mascot'
import { openImporter } from '../components/Importer'
import type { BookMeta, BookStatus, Collection } from '../lib/types'

type Filter = 'all' | BookStatus

const EMOJIS = ['📚', '🌙', '🏖️', '🔥', '💜', '🧠', '☕', '🌿', '🚀', '🎧']

export default function Library() {
  const lumi = useLumi()
  const books = useLive(() => Books.all(), ['books']) || []
  const cols = useLive(() => Collections.all(), ['collections']) || []
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [searching, setSearching] = useState(false)
  const [newCol, setNewCol] = useState(false)
  const [colSheet, setColSheet] = useState<Collection | null>(null)

  const counts = useMemo(() => {
    const c = { all: books.length, reading: 0, next: 0, finished: 0, new: 0 }
    for (const b of books) c[b.status]++
    return c
  }, [books])

  const list = books
    .filter((b) => (filter === 'all' ? true : filter === 'next' ? b.status === 'next' || b.status === 'new' : b.status === filter))
    .filter((b) => !q || (b.title + ' ' + b.author).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.lastOpenedAt || b.addedAt) - (a.lastOpenedAt || a.addedAt))

  return (
    <div className="screen library">
      <header className="lib-head">
        <div>
          <h1 className="display">Rak Buku</h1>
          <p className="muted">{books.length} buku</p>
        </div>
        <div className="row gap-s">
          <button className="round-btn light" onClick={() => setSearching((s) => !s)} aria-label="Cari">
            <Search size={20} />
          </button>
          <div className="lib-mascot">
            <Mascot flat shape="bun" color={lumi} mood="focus" size={58} shadow={false} />
          </div>
        </div>
      </header>
      {searching && <input className="search-input" autoFocus placeholder="Cari judul atau penulis…" value={q} onChange={(e) => setQ(e.target.value)} />}

      <div className="chips-row">
        <Chip active={filter === 'all'} onClick={() => setFilter('all')}>Semua ({counts.all})</Chip>
        <Chip active={filter === 'reading'} onClick={() => setFilter('reading')}>Dibaca ({counts.reading})</Chip>
        <Chip active={filter === 'next'} onClick={() => setFilter('next')}>Nanti ({counts.next + counts.new})</Chip>
        <Chip active={filter === 'finished'} onClick={() => setFilter('finished')}>Selesai ({counts.finished})</Chip>
      </div>

      <button className="link new-col" onClick={() => setNewCol(true)}>
        <Plus size={18} /> Koleksi baru
      </button>

      {cols.map((c) => {
        const inCol = books.filter((b) => b.collectionIds.includes(c.id))
        return (
          <section key={c.id} className="shelf">
            <div className="shelf-stack" onClick={() => setColSheet(c)}>
              {inCol.slice(0, 5).map((b, i, arr) => (
                <div key={b.id} className="fan" style={{ ['--i' as string]: i - (arr.length - 1) / 2 }}>
                  <Cover book={b} />
                </div>
              ))}
              {!inCol.length && <div className="fan-empty">Tambahkan buku dari halaman detail</div>}
            </div>
            <div className="shelf-glass" style={{ background: `linear-gradient(120deg, ${c.color}cc, ${c.color}55)` }}>
              <button className="glass-btn" onClick={() => setColSheet(c)} aria-label="Opsi koleksi">
                <MoreHorizontal size={20} />
              </button>
            </div>
            <div className="shelf-label">
              <b>
                {c.name} {c.emoji}
              </b>
              <small>
                <i style={{ background: c.color }} /> {inCol.length} buku
              </small>
            </div>
          </section>
        )
      })}

      {list.length === 0 ? (
        <div className="empty-lib">
          <Mascot flat shape="cloud" color={lumi} mood={books.length ? 'think' : 'sad'} size={130} shadow={false} />
          <p className="muted">{books.length ? 'Tidak ada buku di sini.' : 'Belum ada buku. Ketuk + untuk menambahkan.'}</p>
          {!books.length && (
            <button className="btn primary" onClick={openImporter}>
              Tambah buku
            </button>
          )}
        </div>
      ) : (
        <div className="book-grid">
          {list.map((b, i) => (
            <BookTile key={b.id} b={b} i={i} />
          ))}
        </div>
      )}

      <NewCollectionSheet open={newCol} onClose={() => setNewCol(false)} />
      <Sheet open={!!colSheet} onClose={() => setColSheet(null)} title={colSheet ? `${colSheet.emoji} ${colSheet.name}` : ''}>
        {colSheet && (
          <div className="stack">
            {books
              .filter((b) => b.collectionIds.includes(colSheet.id))
              .map((b) => (
                <button key={b.id} className="list-row" onClick={() => go(`book/${b.id}`)}>
                  <Cover book={b} className="cover-xs" />
                  <div>
                    <b>{b.title}</b>
                    <small>{b.author}</small>
                  </div>
                </button>
              ))}
            <button
              className="btn danger"
              onClick={async () => {
                await Collections.remove(colSheet.id)
                setColSheet(null)
                toast('Koleksi dihapus')
              }}
            >
              Hapus koleksi
            </button>
          </div>
        )}
      </Sheet>
    </div>
  )
}

function BookTile({ b, i }: { b: BookMeta; i: number }) {
  const pct = Math.round((b.status === 'finished' ? 1 : b.progress) * 100)
  const tag = b.status === 'finished' ? 'Tamat ✓' : b.status === 'reading' ? `${pct}%` : b.status === 'next' ? 'Nanti' : 'Baru'
  return (
    <button className="book-tile" style={{ animationDelay: `${Math.min(i, 12) * 45}ms`, ['--c' as string]: b.color }} onClick={() => go(`book/${b.id}`)}>
      <div className="tile-stage">
        <div className="tile-book">
          <Cover book={b} className="tile-cover" />
        </div>
        <span className={`sticker ${b.status === 'reading' ? '' : b.status === 'finished' ? 'done' : 'new'}`}>{tag}</span>
      </div>
      <div className="tile-meta">
        <b className="tile-title">{b.title}</b>
        <small className="tile-sub">
          {b.format.toUpperCase()} · {b.author}
        </small>
        {b.status === 'reading' && (
          <div className="bar tile-bar">
            <i style={{ width: `${Math.max(4, pct)}%` }} />
          </div>
        )}
      </div>
    </button>
  )
}

function NewCollectionSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState(EMOJIS[0])
  const [color, setColor] = useState(BLOCK_COLORS[3])
  return (
    <Sheet open={open} onClose={onClose} title="Koleksi baru">
      <div className="stack">
        <input className="field" placeholder="Nama koleksi, mis. Bacaan pantai" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="emoji-row">
          {EMOJIS.map((e) => (
            <button key={e} className={`emoji-btn ${emoji === e ? 'on' : ''}`} onClick={() => setEmoji(e)}>
              {e}
            </button>
          ))}
        </div>
        <div className="emoji-row">
          {BLOCK_COLORS.map((c) => (
            <button key={c} className={`color-dot ${color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />
          ))}
        </div>
        <button
          className="btn primary"
          disabled={!name.trim()}
          onClick={async () => {
            await Collections.put({ id: uid(), name: name.trim(), emoji, color, createdAt: Date.now() })
            setName('')
            onClose()
            toast('Koleksi dibuat', emoji)
          }}
        >
          Buat koleksi
        </button>
      </div>
    </Sheet>
  )
}
