import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ACCEPT, importFile, saveParsed } from '../lib/importers'
import { go } from '../lib/router'
import { tap } from '../lib/native'
import { Mascot } from './Mascot'
import { toast } from './ui'

type State = { active: boolean; name: string; progress: number; label: string; done?: boolean; error?: string }
let open: (() => void) | null = null
let runFiles: ((files: File[]) => void) | null = null

export function openImporter() {
  open?.()
}

export async function addSampleBook() {
  const [{ parseMarkdown }, { SAMPLE_MD, SAMPLE_TITLE }] = await Promise.all([import('../lib/importers/text'), import('../lib/sample')])
  const parsed = parseMarkdown(SAMPLE_MD, 'sample.md')
  parsed.title = SAMPLE_TITLE
  parsed.author = 'Lumi Original'
  parsed.chapters = parsed.chapters.filter((c) => c.title !== SAMPLE_TITLE)
  const blob = new Blob([SAMPLE_MD], { type: 'text/markdown' })
  const meta = await saveParsed(parsed, 'md', Object.assign(blob, { name: 'sample.md' }), blob.size)
  return meta
}

export function ImporterHost() {
  const input = useRef<HTMLInputElement>(null)
  const [st, setSt] = useState<State>({ active: false, name: '', progress: 0, label: '' })
  const [dragging, setDragging] = useState(false)

  const run = async (files: File[]) => {
    if (!files.length) return
    let lastId = ''
    let ok = 0
    for (const f of files) {
      setSt({ active: true, name: f.name, progress: 0, label: 'Nyam… membuka buku' })
      try {
        const meta = await importFile(f, (p, label) => setSt((s) => ({ ...s, progress: p, label })))
        lastId = meta.id
        ok++
        setSt((s) => ({ ...s, progress: 1, label: 'Masuk rak!', done: true }))
        tap('heavy')
        await new Promise((r) => setTimeout(r, 650))
      } catch (e) {
        console.error(e)
        setSt((s) => ({ ...s, error: e instanceof Error ? e.message : String(e) }))
        await new Promise((r) => setTimeout(r, 2200))
      }
    }
    setSt({ active: false, name: '', progress: 0, label: '' })
    if (ok === 1 && lastId) go(`book/${lastId}`)
    else if (ok > 1) {
      toast(`${ok} buku masuk rak`, '📚')
      go('library')
    }
  }

  useEffect(() => {
    open = () => input.current?.click()
    runFiles = run
    // PWA file handling ("Open with Lumi")
    const lq = (window as unknown as { launchQueue?: { setConsumer: (f: (p: { files: FileSystemFileHandle[] }) => void) => void } }).launchQueue
    lq?.setConsumer(async (params) => {
      const files = await Promise.all(params.files.map((h) => h.getFile()))
      runFiles?.(files)
    })
    // drag & drop on desktop
    let depth = 0
    const enter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      depth++
      setDragging(true)
    }
    const leave = () => {
      depth = Math.max(0, depth - 1)
      if (!depth) setDragging(false)
    }
    const over = (e: DragEvent) => e.preventDefault()
    const drop = (e: DragEvent) => {
      e.preventDefault()
      depth = 0
      setDragging(false)
      runFiles?.(Array.from(e.dataTransfer?.files || []))
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      open = null
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          run(Array.from(e.target.files || []))
          e.target.value = ''
        }}
      />
      {(st.active || dragging) &&
        createPortal(
          <div className={`import-overlay ${dragging ? 'is-drag' : ''}`}>
            <div className="import-card">
              <div className={`import-mascot ${st.done ? 'yum' : 'chomp'}`}>
                <Mascot shape="cloud" color="#FFD93B" mood={st.error ? 'sad' : st.done ? 'star' : dragging ? 'surprised' : 'happy'} size={170} talking={!dragging && !st.done && !st.error} />
                {!dragging && !st.done && !st.error && <div className="import-book-fly" />}
              </div>
              <h2 className="display">{dragging ? 'Lepas di sini!' : st.error ? 'Waduh…' : st.done ? 'Masuk rak!' : 'Nyam nyam…'}</h2>
              <p className="muted">{dragging ? 'EPUB, PDF, TXT, MD, DOCX, FB2, CBZ' : st.error || st.name}</p>
              {!dragging && !st.error && (
                <div className="import-bar">
                  <i style={{ width: `${Math.round(st.progress * 100)}%` }} />
                </div>
              )}
              {!dragging && !st.error && <p className="tiny">{st.label}</p>}
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
