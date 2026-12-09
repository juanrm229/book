import { useState } from 'react'
import { Search, Trash2, Volume2 } from 'lucide-react'
import { Vocab } from '../lib/db'
import { useLive } from '../lib/store'
import { go } from '../lib/router'
import { strength } from '../lib/srs'
import { speak } from '../lib/tts'
import { tap } from '../lib/native'
import { useLumi } from '../lib/phase'
import { Mascot } from '../components/Mascot'
import type { VocabItem } from '../lib/types'

export default function VocabScreen() {
  const lumi = useLumi()
  const list = useLive(() => Vocab.all(), ['vocab']) || []
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const due = list.filter((v) => v.due <= Date.now())
  const shown = list
    .filter((v) => !q || (v.word + v.meaning + (v.bookTitle || '')).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.createdAt - a.createdAt)
  const mastered = list.filter((v) => strength(v) > 0.7).length

  return (
    <div className="screen vocab">
      <section className="vocab-hero">
        <header className="topbar">
          <span className="eyebrow">Kosakata</span>
        </header>
        <div className="vocab-hero-row">
          <div>
            <h1 className="vocab-count">
              {list.length} <span>kata</span>
            </h1>
            <p>
              {mastered} sudah nempel · {due.length} siap diulang
            </p>
          </div>
        </div>
        <div className="vocab-mascot">
          <Mascot flat shape="bun" color={lumi} mood={due.length ? 'focus' : 'love'} size="min(40vw, 170px)" shadow={false} />
        </div>
        <button className="btn primary big wide" disabled={!due.length} onClick={() => (tap('medium'), go('review'))}>
          {due.length ? `Latihan sekarang (${due.length})` : 'Belum ada yang perlu diulang'}
        </button>
      </section>

      <div className="vocab-body">
        {list.length > 0 && (
          <div className="search-wrap">
            <Search size={18} />
            <input placeholder="Cari kata…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        )}
        {list.length === 0 && (
          <div className="empty card">
            <p className="title-lg">Belum ada kata tersimpan</p>
            <p className="muted">Saat membaca, ketuk kata yang sulit lalu tekan “Simpan ke Kosakata”. Lumi akan mengulangnya di waktu yang pas biar nempel.</p>
          </div>
        )}
        <div className="vocab-list">
          {shown.map((v) => (
            <VocabCard key={v.id} v={v} open={open === v.id} toggle={() => setOpen(open === v.id ? null : v.id)} />
          ))}
        </div>
      </div>
    </div>
  )
}

function VocabCard({ v, open, toggle }: { v: VocabItem; open: boolean; toggle: () => void }) {
  const st = strength(v)
  return (
    <div className={`vocab-card ${open ? 'open' : ''}`} onClick={toggle}>
      <div className="vc-top">
        <div>
          <b className="vc-word">{v.lemma || v.word}</b>
          {v.ipa && <span className="ipa">{v.ipa}</span>}
        </div>
        <div className="vc-strength" title="Seberapa nempel">
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} className={st * 5 > i ? 'on' : ''} />
          ))}
        </div>
      </div>
      <p className="vc-meaning">{v.meaning}</p>
      {open && (
        <div className="vc-more" onClick={(e) => e.stopPropagation()}>
          {v.simple && (
            <p>
              <span className="tag">Simple</span> {v.simple}
            </p>
          )}
          {v.nuance && (
            <p>
              <span className="tag pink">Rasa</span> {v.nuance}
            </p>
          )}
          <blockquote>“{v.sentence}”</blockquote>
          {v.bookTitle && <small className="muted">dari {v.bookTitle}</small>}
          <div className="row gap-s">
            <button className="btn sm" onClick={() => speak(v.lemma || v.word, { lang: 'en-US', rate: 0.9 }).catch(() => {})}>
              <Volume2 size={16} /> Ucapkan
            </button>
            <button className="btn sm danger" onClick={() => Vocab.remove(v.id)}>
              <Trash2 size={16} /> Hapus
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
