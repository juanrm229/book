import { useEffect, useState } from 'react'
import { ArrowLeft, Download, Eye, EyeOff, KeyRound, Upload } from 'lucide-react'
import { setSettings, useSettings, type AiModel, type Settings } from '../lib/store'
import { back } from '../lib/router'
import { testKey } from '../lib/ai'
import { Books, Collections, Highlights, Sessions, Vocab, db } from '../lib/db'
import { useLumi } from '../lib/phase'
import { Mascot } from '../components/Mascot'
import { toast } from '../components/ui'
import { Toggle } from './reader/sheets'

const LANGS = ['Bahasa Indonesia', 'Basa Jawa', 'Basa Sunda', 'English (simplified)', 'Bahasa Melayu', '日本語', '한국어', 'Español', 'Français', 'Deutsch']
const MODELS: { id: AiModel; label: string; sub: string }[] = [
  { id: 'claude-opus-5-5', label: 'Opus 5.5', sub: 'Paling cerdas & paling peka rasa bahasa (default)' },
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', sub: 'Seimbang: cepat dan tetap halus' },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5', sub: 'Kilat & paling hemat' },
]
const LEVELS: Settings['englishLevel'][] = ['A2', 'B1', 'B2', 'C1']

export default function SettingsScreen() {
  const lumi = useLumi()
  const s = useSettings()
  const [show, setShow] = useState(false)
  const [testing, setTesting] = useState<'idle' | 'busy' | 'ok' | 'fail'>('idle')
  const [testMsg, setTestMsg] = useState('')
  const [usage, setUsage] = useState('')

  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => {
      if (e.usage !== undefined) setUsage(`${(e.usage / 1024 / 1024).toFixed(1)} MB dipakai`)
    })
  }, [])

  const exportBackup = async () => {
    const [books, highlights, vocab, sessions, collections] = await Promise.all([Books.all(), Highlights.all(), Vocab.all(), Sessions.all(), Collections.all()])
    const settings: Partial<Settings> = { ...s }
    delete settings.apiKey
    const data = { app: 'lumi', version: 1, exportedAt: new Date().toISOString(), settings, books: books.map((b) => ({ ...b, cover: undefined })), highlights, vocab, sessions, collections }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
    a.download = `lumi-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    toast('Cadangan diunduh', '💾')
  }

  const importBackup = (file: File) => {
    file.text().then(async (t) => {
      try {
        const d = JSON.parse(t)
        if (d.app !== 'lumi') throw new Error('Bukan file cadangan Lumi')
        for (const h of d.highlights || []) await Highlights.put(h)
        for (const v of d.vocab || []) await Vocab.put(v)
        for (const x of d.sessions || []) await Sessions.put(x)
        for (const c of d.collections || []) await Collections.put(c)
        // only restore progress for books that exist on this device
        for (const b of d.books || []) {
          const cur = await Books.get(b.id)
          if (cur) await Books.patch(b.id, { position: b.position, progress: b.progress, status: b.status, timeSpent: b.timeSpent, bookmarks: b.bookmarks, collectionIds: b.collectionIds })
        }
        if (d.settings) setSettings({ ...d.settings, apiKey: s.apiKey })
        toast('Cadangan dipulihkan', '✅')
      } catch (e) {
        toast(e instanceof Error ? e.message : 'Gagal memulihkan', '😵')
      }
    })
  }

  return (
    <div className="screen settings">
      <header className="settings-head">
        <button className="round-btn light" onClick={() => back()} aria-label="Kembali">
          <ArrowLeft size={22} />
        </button>
        <h1 className="display">Pengaturan</h1>
        <Mascot flat shape="blob" color={lumi} mood="wink" size={60} shadow={false} />
      </header>

      <section className="set-card">
        <h3>Profil</h3>
        <label className="field-label">Nama panggilan</label>
        <input className="field" value={s.name} onChange={(e) => setSettings({ name: e.target.value })} placeholder="Nama kamu" />
      </section>

      <section className="set-card">
        <h3>Tampilan</h3>
        <p className="muted small">Otomatis: Lumi ikut waktu, hangat di pagi hari, teduh di malam hari.</p>
        <div className="seg">
          {(
            [
              ['auto', 'Otomatis'],
              ['light', 'Terang'],
              ['dark', 'Gelap'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={s.appearance === k ? 'on' : ''} onClick={() => setSettings({ appearance: k })}>
              {l}
            </button>
          ))}
        </div>
      </section>

      <section className="set-card">
        <h3>Bahasa</h3>
        <label className="field-label">Terjemahkan ke</label>
        <select className="field" value={s.targetLang} onChange={(e) => setSettings({ targetLang: e.target.value })}>
          {LANGS.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
        <label className="field-label">Level bahasa Inggris</label>
        <div className="seg">
          {LEVELS.map((l) => (
            <button key={l} className={s.englishLevel === l ? 'on' : ''} onClick={() => setSettings({ englishLevel: l })}>
              {l}
            </button>
          ))}
        </div>
        <label className="field-label">Gaya terjemahan mode 2 bahasa</label>
        <div className="seg">
          {(
            [
              ['rasa', 'Rasa Asli'],
              ['santai', 'Santai'],
              ['harfiah', 'Harfiah'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={s.translateStyle === k ? 'on' : ''} onClick={() => setSettings({ translateStyle: k })}>
              {l}
            </button>
          ))}
        </div>
      </section>

      <section className="set-card ai">
        <h3>
          <KeyRound size={18} /> Otak AI Lumi (Claude)
        </h3>
        <p className="muted small">
          Arti kata dalam konteks, terjemahan “Rasa Asli”, dan Tanya Lumi memakai Claude dari Anthropic. Buat API key di <b>console.anthropic.com</b>, lalu tempel di sini. Key hanya disimpan di perangkat ini dan dikirim langsung ke Anthropic.
        </p>
        <div className="key-row">
          <input
            className="field"
            type={show ? 'text' : 'password'}
            value={s.apiKey}
            onChange={(e) => {
              setSettings({ apiKey: e.target.value.trim() })
              setTesting('idle')
            }}
            placeholder="sk-ant-…"
            autoComplete="off"
            spellCheck={false}
          />
          <button className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? 'Sembunyikan' : 'Tampilkan'}>
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
        <button
          className={`btn ${testing === 'ok' ? 'done' : ''}`}
          disabled={!s.apiKey || testing === 'busy'}
          onClick={async () => {
            setTesting('busy')
            try {
              await testKey()
              setTesting('ok')
              setTestMsg('Tersambung! Lumi siap membantu.')
            } catch (e) {
              setTesting('fail')
              setTestMsg(e instanceof Error ? e.message : String(e))
            }
          }}
        >
          {testing === 'busy' ? 'Mengetes…' : testing === 'ok' ? 'Tersambung ✓' : 'Tes koneksi'}
        </button>
        {testing === 'fail' && <p className="err-text">{testMsg}</p>}
        {testing === 'ok' && <p className="ok-text">{testMsg}</p>}
        <label className="field-label">Model</label>
        <div className="model-list">
          {MODELS.map((m) => (
            <button key={m.id} className={`model-opt ${s.model === m.id ? 'on' : ''}`} onClick={() => setSettings({ model: m.id })}>
              <b>{m.label}</b>
              <small>{m.sub}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="set-card">
        <h3>Rasa</h3>
        <Toggle label="Getaran (haptic)" sub="Getar halus saat menekan" on={s.haptics} set={(v) => setSettings({ haptics: v })} />
      </section>

      <section className="set-card">
        <h3>Data</h3>
        <p className="muted small">Semua buku disimpan di perangkat ini{usage ? ` · ${usage}` : ''}.</p>
        <div className="row gap-s wrap">
          <button className="btn sm" onClick={exportBackup}>
            <Download size={16} /> Cadangkan progres
          </button>
          <label className="btn sm">
            <Upload size={16} /> Pulihkan
            <input type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importBackup(e.target.files[0])} />
          </label>
        </div>
        <button
          className="btn danger sm"
          onClick={async () => {
            if (!confirm('Hapus SEMUA buku, highlight, kosakata, dan statistik? Tidak bisa dibatalkan.')) return
            const d = await db()
            for (const st of ['books', 'contents', 'files', 'highlights', 'vocab', 'sessions', 'collections', 'chats', 'cache'] as const) await d.clear(st)
            location.reload()
          }}
        >
          Hapus semua data
        </button>
      </section>

      <section className="set-card about">
        <Mascot flat shape="cloud" color={lumi} mood="happy" size={80} shadow={false} />
        <div>
          <b>Lumi — Teman Baca</b>
          <p className="muted small">Versi 1.0 · Dibuat dengan ❤ untuk para pembaca.</p>
          <button className="link" onClick={() => setSettings({ onboarded: false })}>
            Ulangi perkenalan
          </button>
        </div>
      </section>
    </div>
  )
}
