import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  Bookmark,
  Copy,
  Headphones,
  Languages,
  ListTree,
  MessageCircleQuestion,
  Pause,
  Play,
  Search,
  SkipBack,
  SkipForward,
  Sparkles,
  StickyNote,
  Type,
  Volume2,
  Waves,
  X,
  Focus,
} from 'lucide-react'
import { Books, Cache, Contents, Highlights, Sessions, uid } from '../../lib/db'
import { getSettings, useLive, useSettings } from '../../lib/store'
import { HARD_FOR, paragraphGrade } from '../../lib/readability'
import { back, go, hashQuery } from '../../lib/router'
import { AiError, translateBatch, type BookContext } from '../../lib/ai'
import { SessionTracker, dayKey, minutesByDay, averageWpm, minutesFor } from '../../lib/stats'
import { chunks, speak, stopSpeaking } from '../../lib/tts'
import { currentSoundscape, stopAll as stopAmbient, type Soundscape } from '../../lib/ambient'
import { setStatusBar, tap } from '../../lib/native'
import { Confetti, toast } from '../../components/ui'
import { Mascot, type MascotMood } from '../../components/Mascot'
import type { BookContent, BookMeta, Highlight, HighlightColor, Position } from '../../lib/types'
import { flash, indexBlocks, offsetOf, rangeFromOffsets, textOf, unwrap, wordAt, wrapOffsets } from './dom'
import {
  AmbientSheet,
  AppearanceSheet,
  ChapterEnd,
  CompanionSheet,
  FONT_CSS,
  HighlightSheet,
  HL_COLORS,
  SearchSheet,
  TocSheet,
  TranslateSheet,
  WordSheet,
} from './sheets'
import { closePdf, hydratePdfFigures, PdfOriginal } from './pdfview'
import { SessionEnd, SessionRing } from './session'
import { currentChrome } from '../../lib/phase'

type SheetName = 'word' | 'translate' | 'companion' | 'appearance' | 'toc' | 'search' | 'ambient' | 'highlight'
type Anchor = { pi: number } | { last: true } | { frac: number } | { offset: number; len: number } | { hl: string }
interface Sel {
  text: string
  start: number
  end: number
  rect: DOMRect
}

const NO_HL: Highlight[] = []

const THEME_BG: Record<string, [string, boolean]> = {
  paper: ['#FBF5E9', false],
  white: ['#FFFFFF', false],
  sepia: ['#F1E3C8', false],
  sage: ['#DCE8D9', false],
  lilac: ['#ECE6FF', false],
  night: ['#121212', true],
}

export default function Reader({ id }: { id: string }) {
  const s = useSettings()
  const [book, setBook] = useState<BookMeta | null>(null)
  const [content, setContent] = useState<BookContent | null>(null)
  const hlLive = useLive(() => Highlights.forBook(id), ['highlights'], [id])
  const highlights = useMemo(() => hlLive || NO_HL, [hlLive])
  const sessions = useLive(() => Sessions.all(), ['sessions']) || []

  const [chapter, setChapter] = useState(0)
  const [page, setPage] = useState(0)
  const [pages, setPages] = useState(1)
  const [chrome, setChrome] = useState(true)
  const turnRef = useRef<HTMLDivElement>(null)
  const [lumiMood, setLumiMood] = useState<MascotMood | null>(null)
  const lumiT = useRef(0)
  const react = (m: MascotMood, ms = 1600) => {
    setLumiMood(m)
    clearTimeout(lumiT.current)
    lumiT.current = window.setTimeout(() => setLumiMood(null), ms)
  }
  const chromeRef = useRef(chrome)
  chromeRef.current = chrome
  const touched = useRef(false)
  // show the controls on open, then get out of the way unless the reader used them
  useEffect(() => {
    touched.current = false
    const t = setTimeout(() => !touched.current && setChrome(false), 3200)
    return () => clearTimeout(t)
  }, [id])
  const [sheet, setSheet] = useState<SheetName | null>(null)
  const [wordHit, setWordHit] = useState<{ word: string; sentence: string } | null>(null)
  const [sel, setSel] = useState<Sel | null>(null)
  const [tr, setTr] = useState<{ text: string; before?: string; mode: 'rasa' | 'jelas' | 'mudah'; sel?: Sel } | null>(null)
  const [bilingual, setBilingual] = useState(false)
  const [ttsOn, setTtsOn] = useState(false)
  const [ttsPlaying, setTtsPlaying] = useState(false)
  const [rate, setRate] = useState(1)
  const [focus, setFocus] = useState(false)
  const [ambient, setAmbient] = useState<Soundscape>(currentSoundscape())
  const [chEnd, setChEnd] = useState(false)
  const [pdfOriginal, setPdfOriginal] = useState(false)
  const [editHl, setEditHl] = useState<Highlight | null>(null)
  const [preset, setPreset] = useState<string>()
  const [confetti, setConfetti] = useState(0)
  const [scrollFrac, setScrollFrac] = useState(0)
  // a timed reading session started from Home (?session=20)
  const [sessionMin, setSessionMin] = useState(() => Math.max(0, Math.min(180, Number(hashQuery().get('session')) || 0)))
  const [sessionEnd, setSessionEnd] = useState(false)
  const sessionStart = useRef<number | null>(null)
  const sessionSeconds = useCallback(() => tracker.current?.seconds || 0, [])
  const onSessionDone = useCallback(() => {
    tap('heavy')
    setSessionEnd(true)
  }, [])

  const vpRef = useRef<HTMLDivElement>(null)
  const artRef = useRef<HTMLElement>(null)
  const tracker = useRef<SessionTracker | null>(null)
  const pending = useRef<Anchor | null>(null)
  const afterRender = useRef<(() => void) | null>(null)
  const urls = useRef(new Map<string, string>())
  const blocks = useRef<HTMLElement[]>([])
  const st = useRef({ chapter: 0, page: 0, pages: 1, W: 0 })
  const saveT = useRef(0)
  const relayoutT = useRef(0)
  const tts = useRef({ active: false, pi: 0 })
  const bookRef = useRef<BookMeta | null>(null)
  bookRef.current = book
  const paged = s.paged && !focus

  /* ---------------------------- loading ---------------------------- */
  useEffect(() => {
    let alive = true
    Promise.all([Books.get(id), Contents.get(id)]).then(async ([b, c]) => {
      if (!alive || !b || !c) return
      const q = hashQuery()
      let anchor: Anchor = { pi: b.position.pi }
      let ch = Math.min(b.position.chapter, c.chapters.length - 1)
      const hlId = q.get('hl')
      if (hlId) {
        const h = (await Highlights.forBook(id)).find((x) => x.id === hlId)
        if (h) {
          ch = h.chapter
          anchor = { hl: h.id }
        }
      }
      pending.current = anchor
      st.current.chapter = ch
      setChapter(ch)
      setContent(c)
      const patch: Partial<BookMeta> = { lastOpenedAt: Date.now(), status: b.status === 'finished' ? 'finished' : 'reading' }
      setBook({ ...b, ...patch })
      Books.patch(id, patch)
      tracker.current = new SessionTracker(b)
      sessionStart.current = b.progress
      if (q.has('listen')) setTimeout(() => startTts(), 600)
    })
    return () => {
      alive = false
      tracker.current?.stop()
      tts.current.active = false
      stopSpeaking()
      stopAmbient()
      urls.current.forEach((u) => URL.revokeObjectURL(u))
      closePdf(id)
      flash('lumi-word', null)
      flash('lumi-search', null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    const [bg, dark] = THEME_BG[s.theme]
    setStatusBar(bg, dark)
    return () => {
      setStatusBar(...currentChrome())
    }
  }, [s.theme])

  /* ------------------------- geometry helpers ------------------------ */
  const pageOfRect = (r: DOMRect) => {
    const art = artRef.current!
    const a = art.getBoundingClientRect()
    return Math.max(0, Math.min(st.current.pages - 1, Math.floor((r.left - a.left + 2) / st.current.W)))
  }

  const currentAnchor = useCallback((): Anchor => {
    const art = artRef.current
    const vp = vpRef.current
    if (!art || !vp) return { pi: 0 }
    const bl = blocks.current
    if (paged) {
      const a = art.getBoundingClientRect()
      const minX = st.current.page * st.current.W - 2
      for (const b of bl) {
        const r = b.getBoundingClientRect()
        if (r.width === 0 && r.height === 0) continue
        if (r.left - a.left >= minX) return { pi: Number(b.dataset.pi) }
      }
      return { last: true }
    }
    const top = vp.getBoundingClientRect().top + 4
    for (const b of bl) if (b.getBoundingClientRect().bottom > top) return { pi: Number(b.dataset.pi) }
    return { pi: 0 }
  }, [paged])

  const commit = useCallback(() => {
    const b = bookRef.current
    if (!b || !content) return
    const vp = vpRef.current!
    const a = currentAnchor()
    const frac = paged
      ? st.current.pages > 1
        ? st.current.page / (st.current.pages - 1)
        : 1
      : vp.scrollHeight - vp.clientHeight > 0
        ? vp.scrollTop / (vp.scrollHeight - vp.clientHeight)
        : 1
    if (!paged) setScrollFrac(frac)
    let before = 0
    for (let i = 0; i < st.current.chapter; i++) before += content.chapters[i].chars
    const progress = Math.min(1, (before + frac * content.chapters[st.current.chapter].chars) / Math.max(1, b.totalChars))
    const position: Position = { chapter: st.current.chapter, pi: 'pi' in a ? a.pi : blocks.current.length - 1, frac }
    tracker.current?.setProgress(progress)
    tracker.current?.ping()
    clearTimeout(saveT.current)
    saveT.current = window.setTimeout(() => {
      setBook((x) => (x ? { ...x, position, progress } : x))
      Books.patch(b.id, { position, progress })
    }, 500)
  }, [content, currentAnchor, paged])

  const showPage = useCallback(
    (p: number, animate = true) => {
      const art = artRef.current
      if (!art) return
      const old = st.current.page
      st.current.page = p
      setPage(p)
      // a soft page edge sweeps across, like paper turning
      const band = turnRef.current
      if (animate && p !== old && band?.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const W = st.current.W
        const dir = p > old ? 1 : -1
        band.style.transform = dir > 0 ? 'none' : 'scaleX(-1)'
        band.animate(
          [
            { translate: `${dir > 0 ? W : -90}px 0`, opacity: 0 },
            { opacity: 1, offset: 0.25 },
            { translate: `${dir > 0 ? -90 : W}px 0`, opacity: 0 },
          ],
          { duration: 560, easing: 'cubic-bezier(.25,.8,.3,1)' },
        )
      }
      art.style.transition = animate ? 'transform .42s cubic-bezier(.2,.85,.25,1)' : 'none'
      art.style.transform = `translate3d(${-p * st.current.W}px,0,0)`
      commit()
    },
    [commit],
  )

  const relayout = useCallback(
    (anchor?: Anchor | null) => {
      const art = artRef.current
      const vp = vpRef.current
      if (!art || !vp || !content) return
      const target = anchor ?? currentAnchor()
      const m = getSettings().margin
      if (paged) {
        const W = vp.clientWidth
        const two = W >= 980
        art.style.width = `${W}px`
        art.style.height = `${vp.clientHeight}px`
        art.style.columnWidth = `${two ? (W - 4 * m) / 2 : W - 2 * m}px`
        art.style.columnGap = `${2 * m}px`
        art.style.columnFill = 'auto'
        st.current.W = W
        art.style.transition = 'none'
        art.style.transform = `translate3d(${-st.current.page * W}px,0,0)`
        const end = art.querySelector('.r-end')
        const a = art.getBoundingClientRect()
        const n = end ? Math.max(1, Math.floor((end.getBoundingClientRect().left - a.left) / W) + 1) : 1
        st.current.pages = n
        setPages(n)
        let p = 0
        if ('last' in target) p = n - 1
        else if ('frac' in target) p = Math.round(target.frac * (n - 1))
        else if ('pi' in target) {
          const el = art.querySelector(`[data-pi="${target.pi}"]`)
          p = el ? pageOfRect(el.getBoundingClientRect()) : 0
        } else if ('offset' in target) {
          const r = rangeFromOffsets(art, target.offset, target.offset + target.len)
          if (r) {
            flash('lumi-search', r)
            p = pageOfRect(r.getBoundingClientRect())
          }
        } else if ('hl' in target) {
          const mk = art.querySelector<HTMLElement>(`mark[data-hid="${target.hl}"]`)
          if (mk) {
            mk.classList.add('pulse')
            p = pageOfRect(mk.getBoundingClientRect())
          }
        }
        showPage(Math.max(0, Math.min(n - 1, p)), false)
      } else {
        art.style.width = ''
        art.style.height = ''
        art.style.columnWidth = ''
        art.style.columnGap = ''
        art.style.transform = ''
        art.style.transition = ''
        st.current.pages = 1
        st.current.page = 0
        let el: Element | null = null
        if ('pi' in target) el = art.querySelector(`[data-pi="${target.pi}"]`)
        else if ('hl' in target) el = art.querySelector(`mark[data-hid="${target.hl}"]`)
        else if ('offset' in target) {
          const r = rangeFromOffsets(art, target.offset, target.offset + target.len)
          if (r) {
            flash('lumi-search', r)
            vp.scrollTop += r.getBoundingClientRect().top - vp.getBoundingClientRect().top - vp.clientHeight / 3
          }
        }
        if ('last' in target) vp.scrollTop = vp.scrollHeight
        else if ('frac' in target) vp.scrollTop = target.frac * (vp.scrollHeight - vp.clientHeight)
        else if (el) vp.scrollTop += el.getBoundingClientRect().top - vp.getBoundingClientRect().top - 12
        else if ('pi' in target && target.pi === 0) vp.scrollTop = 0
        commit()
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [content, paged, currentAnchor, showPage, commit],
  )

  const scheduleRelayout = useCallback(() => {
    const a = currentAnchor()
    clearTimeout(relayoutT.current)
    relayoutT.current = window.setTimeout(() => relayout(a), 120)
  }, [currentAnchor, relayout])

  /* ------------------------- chapter rendering ----------------------- */
  const paintHighlights = useCallback(() => {
    const art = artRef.current
    if (!art) return
    unwrap(art, 'mark.hl')
    for (const h of highlights.filter((x) => x.chapter === st.current.chapter).sort((a, b) => a.start - b.start)) {
      wrapOffsets(art, h.start, h.end, () => {
        const m = document.createElement('mark')
        m.className = `hl hl-${h.color}${h.note ? ' has-note' : ''}`
        m.dataset.hid = h.id
        return m
      })
    }
  }, [highlights])

  useLayoutEffect(() => {
    const art = artRef.current
    if (!art || !content || pdfOriginal) return
    const ch = content.chapters[chapter]
    st.current.chapter = chapter
    st.current.page = 0
    art.innerHTML = `${ch.html}<span class="r-end" data-ui="1"></span>`
    art.querySelectorAll<HTMLImageElement>('img[data-asset]').forEach((img) => {
      const key = img.dataset.asset!
      let u = urls.current.get(key)
      if (!u && content.assets[key]) {
        u = URL.createObjectURL(content.assets[key])
        urls.current.set(key, u)
      }
      if (u) {
        img.src = u
        img.decoding = 'async'
        img.onload = () => scheduleRelayout()
      }
    })
    blocks.current = indexBlocks(art)
    markHard(art)
    paintHighlights()
    const stopFigs = book?.format === 'pdf' ? hydratePdfFigures(art, id, scheduleRelayout) : () => {}
    if (!paged && vpRef.current) vpRef.current.scrollTop = 0
    relayout(pending.current || { pi: 0 })
    pending.current = null
    afterRender.current?.()
    afterRender.current = null
    // fonts may load late
    document.fonts?.ready.then(() => scheduleRelayout())
    return stopFigs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, chapter, pdfOriginal])

  // repaint highlights when they change
  useEffect(() => {
    if (!content) return
    paintHighlights()
  }, [paintHighlights, content])

  // relayout when typography / mode / size changes
  useEffect(() => {
    if (!content) return
    const a = currentAnchor()
    requestAnimationFrame(() => relayout(a))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.fontSize, s.lineHeight, s.margin, s.font, s.justify, paged])

  useEffect(() => {
    const onResize = () => scheduleRelayout()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [scheduleRelayout])

  const goChapter = useCallback(
    (i: number, anchor: Anchor) => {
      if (!content) return
      const c = Math.max(0, Math.min(content.chapters.length - 1, i))
      if (c === st.current.chapter) relayout(anchor)
      else {
        pending.current = anchor
        setChapter(c)
      }
    },
    [content, relayout],
  )

  /* ----------------------------- paging ----------------------------- */
  const next = useCallback(() => {
    tracker.current?.ping()
    if (!paged) {
      const vp = vpRef.current!
      vp.scrollBy({ top: vp.clientHeight * 0.88, behavior: 'smooth' })
      return
    }
    tap()
    if (st.current.page < st.current.pages - 1) showPage(st.current.page + 1)
    else setChEnd(true)
  }, [paged, showPage])

  const prev = useCallback(() => {
    tracker.current?.ping()
    if (!paged) {
      const vp = vpRef.current!
      vp.scrollBy({ top: -vp.clientHeight * 0.88, behavior: 'smooth' })
      return
    }
    tap()
    if (st.current.page > 0) showPage(st.current.page - 1)
    else if (st.current.chapter > 0) goChapter(st.current.chapter - 1, { last: true })
  }, [paged, showPage, goChapter])

  const finishChapter = () => {
    if (!content || !book) return
    setChEnd(false)
    if (st.current.chapter >= content.chapters.length - 1) {
      Books.patch(book.id, { status: 'finished', finishedAt: Date.now(), progress: 1 })
      go(`book/${book.id}`, { replace: true })
    } else goChapter(st.current.chapter + 1, { pi: 0 })
  }

  useEffect(() => {
    if (chEnd && content && st.current.chapter >= content.chapters.length - 1) {
      setConfetti((c) => c + 1)
      tap('heavy')
    }
  }, [chEnd, content])

  // keyboard
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (sheet || chEnd || (e.target as HTMLElement).closest('input,textarea')) return
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) {
        e.preventDefault()
        next()
      } else if (['ArrowLeft', 'PageUp'].includes(e.key)) {
        e.preventDefault()
        prev()
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [next, prev, sheet, chEnd])

  /* --------------------------- touch & taps --------------------------- */
  const ptr = useRef<{ x: number; y: number; t: number; drag: boolean; touch: boolean } | null>(null)
  const wheelLock = useRef(0)

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    ptr.current = { x: e.clientX, y: e.clientY, t: performance.now(), drag: false, touch: e.pointerType !== 'mouse' }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const p = ptr.current
    const art = artRef.current
    if (!p || !art || !paged || !p.touch) return
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    if (!p.drag && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.3 && !window.getSelection()?.toString()) {
      p.drag = true
    }
    if (p.drag) {
      const atEdge = (dx > 0 && st.current.page === 0 && st.current.chapter === 0) || (dx < 0 && st.current.page === st.current.pages - 1)
      const ddx = atEdge ? dx * 0.3 : dx
      art.style.transition = 'none'
      art.style.transform = `translate3d(${-st.current.page * st.current.W + ddx}px,0,0)`
    }
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const p = ptr.current
    ptr.current = null
    if (!p) return
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    if (p.drag) {
      if (dx < -st.current.W * 0.12) next()
      else if (dx > st.current.W * 0.12) prev()
      else showPage(st.current.page)
      return
    }
    if (Math.hypot(dx, dy) < 9 && performance.now() - p.t < 500) handleTap(e)
  }

  const handleTap = (e: React.PointerEvent) => {
    touched.current = true
    tracker.current?.ping()
    if (window.getSelection()?.toString()) return
    const target = e.target as HTMLElement
    const dot = target.closest<HTMLElement>('.hard-dot')
    if (dot) {
      const block = dot.parentElement!
      const start = offsetOf(artRef.current!, block, 0)
      tap('light')
      setTr({ text: textOf(block).trim(), before: contextBefore(start), mode: 'mudah' })
      setSheet('translate')
      return
    }
    const mark = target.closest<HTMLElement>('mark.hl')
    if (mark) {
      const h = highlights.find((x) => x.id === mark.dataset.hid)
      if (h) {
        setEditHl(h)
        setSheet('highlight')
        return
      }
    }
    const link = target.closest<HTMLAnchorElement>('a')
    if (link) {
      e.preventDefault()
      if (link.dataset.link) {
        const [c, frag] = link.dataset.link.split('#')
        const art = artRef.current!
        if (Number(c) === st.current.chapter && frag) {
          const el = art.querySelector(`[data-id="${CSS.escape(frag)}"]`)
          const pi = el?.closest<HTMLElement>('[data-pi]')?.dataset.pi
          relayout({ pi: Number(pi || 0) })
        } else goChapter(Number(c), { pi: 0 })
      } else if (link.href) window.open(link.href, '_blank', 'noopener')
      return
    }
    const vp = vpRef.current!.getBoundingClientRect()
    const rx = (e.clientX - vp.left) / vp.width
    if (paged && rx < 0.18) return prev()
    if (paged && rx > 0.82) return next()
    if (chromeRef.current) return setChrome(false)
    const ry = (e.clientY - vp.top) / vp.height
    if (ry < 0.08 || ry > 0.94) return setChrome(true)
    if (getSettings().tapToDefine && !book?.isComic) {
      const hit = wordAt(e.clientX, e.clientY, artRef.current!)
      if (hit) {
        tap()
        flash('lumi-word', hit.range)
        setWordHit({ word: hit.word, sentence: hit.sentence })
        setSheet('word')
        return
      }
    }
    setChrome((c) => !c)
  }

  const onWheel = (e: React.WheelEvent) => {
    if (!paged) return
    const now = performance.now()
    if (now < wheelLock.current) return
    const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX
    if (Math.abs(d) < 25) return
    wheelLock.current = now + 380
    if (d > 0) next()
    else prev()
  }

  const scrollT = useRef(0)
  const onScroll = () => {
    if (paged) return
    clearTimeout(scrollT.current)
    scrollT.current = window.setTimeout(() => {
      commit()
      if (focus) {
        const vp = vpRef.current!.getBoundingClientRect()
        const mid = vp.top + vp.height * 0.4
        let best: HTMLElement | null = null
        for (const b of blocks.current) {
          const r = b.getBoundingClientRect()
          if (r.top <= mid && r.bottom >= mid) best = b
        }
        blocks.current.forEach((b) => b.classList.toggle('in-focus', b === best))
      }
    }, 120)
  }

  /* --------------------------- selection --------------------------- */
  useEffect(() => {
    let t = 0
    const h = () => {
      clearTimeout(t)
      t = window.setTimeout(() => {
        const art = artRef.current
        const s = window.getSelection()
        if (!art || !s || s.isCollapsed || !s.rangeCount) return setSel(null)
        const r = s.getRangeAt(0)
        if (!art.contains(r.commonAncestorContainer)) return setSel(null)
        const text = s.toString().trim()
        if (!text) return setSel(null)
        setSel({ text, start: offsetOf(art, r.startContainer, r.startOffset), end: offsetOf(art, r.endContainer, r.endOffset), rect: r.getBoundingClientRect() })
      }, 220)
    }
    document.addEventListener('selectionchange', h)
    return () => document.removeEventListener('selectionchange', h)
  }, [])

  const clearSel = () => {
    window.getSelection()?.removeAllRanges()
    setSel(null)
  }

  /** ✦ radar: flag paragraphs that are probably above the reader's English level */
  const markHard = (art: HTMLElement) => {
    const cfg = getSettings()
    if (!cfg.hardRadar || book?.isComic) return
    const limit = HARD_FOR[cfg.englishLevel] ?? 9.5
    art.querySelectorAll<HTMLElement>('[data-pi]').forEach((el) => {
      if (!/^(P|BLOCKQUOTE|LI)$/.test(el.tagName) || el.querySelector('.hard-dot')) return
      const g = paragraphGrade(el.textContent || '')
      if (g === undefined || g <= limit) return
      const d = document.createElement('span')
      d.className = 'hard-dot'
      d.dataset.ui = '1'
      d.title = 'Paragraf sulit — ketuk untuk versi mudah'
      el.prepend(d)
    })
  }
  useEffect(() => {
    const art = artRef.current
    if (!art) return
    art.querySelectorAll('.hard-dot').forEach((d) => d.remove())
    markHard(art)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.hardRadar, s.englishLevel])

  const contextBefore = (start: number) => {
    const art = artRef.current
    if (!art) return ''
    return textOf(art).slice(Math.max(0, start - 800), start)
  }

  const addHighlight = async (color: HighlightColor, note?: string, from?: Sel) => {
    const x = from || sel
    if (!x || !book) return null
    const h: Highlight = { id: uid(), bookId: book.id, chapter: st.current.chapter, start: x.start, end: x.end, text: x.text, color, note, createdAt: Date.now() }
    await Highlights.put(h)
    react('love')
    tap('medium')
    clearSel()
    return h
  }

  /* ---------------------------- bilingual ---------------------------- */
  useEffect(() => {
    if (!bilingual || !content || !book || pdfOriginal) return
    const art = artRef.current
    const vp = vpRef.current
    if (!art || !vp) return
    const set = getSettings()
    const queue = new Set<number>()
    const done = new Set<number>()
    let running = false
    let dead = false
    const ac = new AbortController()
    const keyFor = (pi: number) => `bt:${book.id}:${chapter}:${pi}:${set.targetLang}:${set.translateStyle}`
    const insert = (pi: number, text: string) => {
      const b = art.querySelector<HTMLElement>(`[data-pi="${pi}"]`)
      if (!b || b.querySelector('.para-tr') || b.nextElementSibling?.classList.contains('para-tr')) return
      const d = document.createElement('div')
      d.className = 'para-tr'
      d.dataset.ui = '1'
      d.textContent = text
      if (b.tagName === 'LI' || b.tagName === 'TD' || b.tagName === 'DD') b.appendChild(d)
      else b.after(d)
    }
    const pump = async () => {
      if (running) return
      running = true
      while (queue.size && !dead) {
        const batch = [...queue].sort((a, b) => a - b).slice(0, 8)
        batch.forEach((p) => queue.delete(p))
        const need: number[] = []
        for (const pi of batch) {
          const hit = await Cache.get<string>(keyFor(pi))
          if (hit) insert(pi, hit)
          else need.push(pi)
        }
        if (need.length) {
          try {
            const texts = need.map((pi) => textOf(art.querySelector(`[data-pi="${pi}"]`)!).trim())
            const out = await translateBatch(texts, { book: book.title, author: book.author }, ac.signal)
            if (dead) break
            need.forEach((pi, i) => {
              if (out[i]) {
                insert(pi, out[i])
                Cache.set(keyFor(pi), out[i])
              }
            })
          } catch (e) {
            if (!(e instanceof AiError && e.kind === 'aborted')) {
              toast(e instanceof Error ? e.message : 'Gagal menerjemahkan', '😵')
              setBilingual(false)
            }
            break
          }
        }
        scheduleRelayout()
      }
      running = false
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue
          const pi = Number((e.target as HTMLElement).dataset.pi)
          if (!done.has(pi)) {
            done.add(pi)
            queue.add(pi)
          }
        }
        pump()
      },
      { root: vp, rootMargin: paged ? '0px 100% 0px 0px' : '0px 0px 120% 0px' },
    )
    blocks.current.filter((b) => /^(P|LI|BLOCKQUOTE|DD|DT|H[1-6])$/.test(b.tagName) && textOf(b).trim().length > 1).forEach((b) => io.observe(b))
    return () => {
      dead = true
      ac.abort()
      io.disconnect()
      art.querySelectorAll('.para-tr').forEach((n) => n.remove())
      scheduleRelayout()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bilingual, content, chapter, paged, pdfOriginal])

  /* ------------------------------- TTS ------------------------------- */
  const waitRender = () => new Promise<void>((r) => (afterRender.current = r))

  const ttsRun = async (from: number) => {
    await stopSpeaking()
    tts.current.active = true
    setTtsOn(true)
    setTtsPlaying(true)
    let i = from
    const lang = bookRef.current?.language || 'en-US'
    while (tts.current.active) {
      const bl = blocks.current
      if (i >= bl.length) {
        if (content && st.current.chapter < content.chapters.length - 1) {
          const w = waitRender()
          goChapter(st.current.chapter + 1, { pi: 0 })
          await w
          i = 0
          continue
        }
        break
      }
      const b = bl[i]
      const text = textOf(b).trim()
      if (!text) {
        i++
        continue
      }
      bl.forEach((x) => x.classList.remove('speaking'))
      b.classList.add('speaking')
      tts.current.pi = i
      if (paged) {
        const p = pageOfRect(b.getBoundingClientRect())
        if (p !== st.current.page) showPage(p)
      } else {
        const r = b.getBoundingClientRect()
        const vr = vpRef.current!.getBoundingClientRect()
        if (r.top < vr.top || r.bottom > vr.bottom) b.scrollIntoView({ block: 'center', behavior: 'smooth' })
      }
      try {
        for (const c of chunks(text)) {
          if (!tts.current.active) break
          await speak(c, { lang, rate: rateRef.current })
          tracker.current?.ping()
        }
      } catch {
        if (!tts.current.active) break
      }
      if (tts.current.active) i++
    }
    blocks.current.forEach((x) => x.classList.remove('speaking'))
    setTtsPlaying(false)
  }
  const rateRef = useRef(1)
  rateRef.current = rate

  const startTts = () => {
    const a = currentAnchor()
    ttsRun('pi' in a ? a.pi : 0)
  }
  const pauseTts = () => {
    tts.current.active = false
    stopSpeaking()
    setTtsPlaying(false)
  }
  const closeTts = () => {
    pauseTts()
    setTtsOn(false)
    blocks.current.forEach((x) => x.classList.remove('speaking'))
  }

  /* ----------------------------- context ----------------------------- */
  const plain = useMemo(() => {
    if (!content) return [] as string[]
    return content.chapters.map((c) => {
      const d = new DOMParser().parseFromString(c.html, 'text/html')
      return (d.body.textContent || '').replace(/\n{3,}/g, '\n\n')
    })
  }, [content])

  const getContext = (): BookContext => {
    const b = bookRef.current!
    const parts: string[] = []
    for (let i = 0; i < st.current.chapter; i++) parts.push(`\n\n## ${content!.chapters[i].title}\n${plain[i]}`)
    const a = currentAnchor()
    // include everything up to the end of the current page / viewport
    let upto = 'pi' in a ? a.pi : blocks.current.length
    if (paged) {
      const art = artRef.current!
      const ar = art.getBoundingClientRect()
      const maxX = (st.current.page + 1) * st.current.W
      for (const bl of blocks.current) if (bl.getBoundingClientRect().left - ar.left < maxX) upto = Math.max(upto, Number(bl.dataset.pi))
    } else upto += 12
    const cur = blocks.current.slice(0, upto + 1).map((x) => textOf(x)).join('\n')
    parts.push(`\n\n## ${content!.chapters[st.current.chapter].title} (current chapter, reader is here)\n${cur}`)
    let text = parts.join('')
    const MAX = 600_000
    const truncated = text.length > MAX
    if (truncated) text = text.slice(-MAX)
    return { title: b.title, author: b.author, text, truncated, chapterTitle: content!.chapters[st.current.chapter].title, currentChapterText: cur }
  }

  /* ----------------------------- render ----------------------------- */
  if (!book || !content) {
    return (
      <div className={`reader theme-${s.theme} center`}>
        <Mascot flat shape="blob" color="#F6C75E" mood="think" size={110} shadow={false} />
      </div>
    )
  }

  const ch = content.chapters[chapter]
  const wpm = averageWpm(sessions)
  const chFrac = paged ? (pages > 1 ? page / (pages - 1) : 1) : scrollFrac
  const minsLeftCh = minutesFor((1 - chFrac) * ch.chars, wpm)
  const todayMin = (minutesByDay(sessions).get(dayKey()) || 0) + (tracker.current?.seconds || 0) / 60
  const style = {
    '--r-font': FONT_CSS[s.font],
    '--r-size': `${s.fontSize}px`,
    '--r-lh': s.lineHeight,
    '--m': `${s.margin}px`,
    '--r-align': s.justify ? 'justify' : 'left',
  } as CSSProperties
  const isPdf = book.format === 'pdf'
  const pageToChapter = (p: number) => {
    for (let i = content.chapters.length - 1; i >= 0; i--) {
      const m = content.chapters[i].html.match(/data-page="(\d+)"/)
      if (m && Number(m[1]) <= p) return i
    }
    return 0
  }
  const startPdfPage = Number(ch.html.match(/data-page="(\d+)"/)?.[1] || 1)

  return (
    <div className={`reader theme-${s.theme} ${paged ? 'paged' : 'scroll'} ${chrome ? 'chrome-on' : ''} ${focus ? 'focus-mode' : ''} ${book.isComic ? 'comic' : ''}`} style={style}>
      {/* top chrome */}
      <header className="r-top" onPointerDown={() => (touched.current = true)}>
        <button className="r-icon" onClick={() => back(`book/${book.id}`)} aria-label="Kembali">
          <ArrowLeft size={22} />
        </button>
        <div className="r-title">
          <b>{book.title}</b>
          <small>{ch.title}</small>
        </div>
        <button className="r-icon" onClick={() => setSheet('search')} aria-label="Cari">
          <Search size={20} />
        </button>
        <button className="r-icon" onClick={() => setSheet('toc')} aria-label="Daftar isi">
          <ListTree size={20} />
        </button>
        <button className="r-icon" onClick={() => setSheet('appearance')} aria-label="Tampilan">
          <Type size={20} />
        </button>
      </header>

      <div className="r-chapter-label" onClick={() => setChrome(true)}>
        {ch.title}
      </div>

      {pdfOriginal ? (
        <PdfOriginal
          bookId={book.id}
          startPage={startPdfPage}
          onPage={(p, n) => {
            const c = pageToChapter(p)
            st.current.chapter = c
            const progress = p / n
            tracker.current?.setProgress(progress)
            tracker.current?.ping()
            Books.patch(book.id, { position: { chapter: c, pi: 0, frac: 0 }, progress })
          }}
        />
      ) : (
        <div
          className="r-viewport"
          ref={vpRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            if (ptr.current?.drag) showPage(st.current.page)
            ptr.current = null
          }}
          onWheel={onWheel}
          onScroll={onScroll}
        >
          <article className="r-content" ref={artRef} lang={book.language || 'en'} />
          {paged && <div className="r-turn" ref={turnRef} />}
          {!paged && (
            <div className="r-scroll-end">
              <button className="pill-btn" onClick={() => setChEnd(true)}>
                {chapter < content.chapters.length - 1 ? 'Bab selesai → lanjut' : 'Tamatkan buku 🎉'}
              </button>
            </div>
          )}
        </div>
      )}

      {sessionMin > 0 && <SessionRing minutes={sessionMin} seconds={sessionSeconds} onDone={onSessionDone} />}

      {/* page indicator */}
      <div className="r-foot" onClick={() => setChrome((c) => !c)}>
        <span>{paged ? `${page + 1} / ${pages}` : `${Math.round(chFrac * 100)}%`}</span>
        <span>{minsLeftCh} mnt lagi di bab ini</span>
        <span>{Math.round(book.progress * 100)}%</span>
      </div>

      {/* bottom chrome */}
      <footer className="r-bottom" onPointerDown={() => (touched.current = true)}>
        <div className="r-progress">
          <input
            type="range"
            min={0}
            max={content.chapters.length - 1}
            value={chapter}
            onChange={(e) => goChapter(Number(e.target.value), { pi: 0 })}
            aria-label="Pindah bab"
          />
          <small>
            Bab {chapter + 1} dari {content.chapters.length}
          </small>
        </div>
        <div className="r-tools">
          <button className={`r-tool ${ttsOn ? 'on' : ''}`} onClick={() => (ttsOn ? closeTts() : startTts())} disabled={book.isComic}>
            <Headphones size={20} />
            <span>Dengar</span>
          </button>
          <button className={`r-tool ${bilingual ? 'on' : ''}`} onClick={() => (tap(), setBilingual((b) => !b))} disabled={book.isComic || pdfOriginal}>
            <Languages size={20} />
            <span>2 Bahasa</span>
          </button>
          <button className="r-tool lumi" onClick={() => (setPreset(undefined), setSheet('companion'))} disabled={book.isComic}>
            <span className="lumi-face">
              <Mascot flat shape="blob" color="#FF8A4C" mood={lumiMood || (sheet === 'word' || sheet === 'translate' ? 'think' : 'calm')} size={40} shadow={false} arms={false} nap />
            </span>
            <span>Tanya Lumi</span>
          </button>
          <button className={`r-tool ${ambient !== 'off' ? 'on' : ''}`} onClick={() => setSheet('ambient')}>
            <Waves size={20} />
            <span>Suasana</span>
          </button>
          <button
            className={`r-tool ${focus ? 'on' : ''}`}
            onClick={() => {
              tap()
              setFocus((f) => !f)
              if (!focus) {
                setChrome(false)
                toast('Mode fokus: geser ke bawah, paragraf aktif menyala', '🎯')
              }
            }}
            disabled={pdfOriginal}
          >
            <Focus size={20} />
            <span>Fokus</span>
          </button>
        </div>
      </footer>

      {/* bookmark ribbon */}
      {!pdfOriginal && (
        <button
          className="r-ribbon"
          onClick={async () => {
            const a = currentAnchor()
            const pi = 'pi' in a ? a.pi : 0
            const label = (blocks.current[pi] ? textOf(blocks.current[pi]) : '').trim().slice(0, 80)
            const bm = { id: uid(), position: { chapter: st.current.chapter, pi, frac: 0 }, label, createdAt: Date.now() }
            const bookmarks = [...book.bookmarks, bm]
            setBook({ ...book, bookmarks })
            await Books.patch(book.id, { bookmarks })
            tap('medium')
            toast('Halaman ditandai', '🔖')
          }}
          aria-label="Tandai halaman"
        >
          <Bookmark size={18} />
        </button>
      )}

      {/* selection menu */}
      {sel && !sheet && (
        <div
          className="sel-menu"
          style={{
            left: Math.max(8, Math.min(window.innerWidth - 328, sel.rect.left + sel.rect.width / 2 - 160)),
            top: sel.rect.bottom + 14 + 120 > window.innerHeight ? Math.max(60, sel.rect.top - 120) : sel.rect.bottom + 14,
          }}
          onPointerDown={(e) => e.preventDefault()}
        >
          <div className="sel-row">
            <button onClick={() => (setTr({ text: sel.text, before: contextBefore(sel.start), mode: 'rasa', sel }), setSheet('translate'), clearSel())}>
              <Languages size={18} /> Terjemah
            </button>
            <button onClick={() => (setTr({ text: sel.text, before: contextBefore(sel.start), mode: 'jelas', sel }), setSheet('translate'), clearSel())}>
              <Sparkles size={18} /> Jelasin
            </button>
            <button
              onClick={() => {
                setPreset(`Tentang kutipan ini: "${sel.text.slice(0, 1200)}" — apa maksudnya dalam konteks cerita sejauh ini?`)
                setSheet('companion')
                clearSel()
              }}
            >
              <MessageCircleQuestion size={18} /> Tanya
            </button>
          </div>
          <div className="sel-row">
            {HL_COLORS.map((c) => (
              <button key={c} className={`hl-dot hlc-${c}`} onClick={() => addHighlight(c)} aria-label={`Sorot ${c}`} />
            ))}
            <button
              onClick={async () => {
                const h = await addHighlight('yellow')
                if (h) {
                  setEditHl(h)
                  setSheet('highlight')
                }
              }}
              aria-label="Catatan"
            >
              <StickyNote size={18} />
            </button>
            <button onClick={() => speak(sel.text, { lang: book.language || 'en-US' }).catch(() => {})} aria-label="Dengar">
              <Volume2 size={18} />
            </button>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(sel.text)
                toast('Disalin', '📋')
                clearSel()
              }}
              aria-label="Salin"
            >
              <Copy size={18} />
            </button>
          </div>
        </div>
      )}

      {/* TTS player */}
      {ttsOn && (
        <div className="tts-bar">
          <Mascot flat shape="blob" color="#F6C75E" mood={ttsPlaying ? 'happy' : 'calm'} size={42} shadow={false} track={false} arms={false} talking={ttsPlaying} />
          <button onClick={() => ttsRun(Math.max(0, tts.current.pi - 1))} aria-label="Paragraf sebelumnya">
            <SkipBack size={20} />
          </button>
          <button className="tts-main" onClick={() => (ttsPlaying ? pauseTts() : ttsRun(tts.current.pi))} aria-label={ttsPlaying ? 'Jeda' : 'Putar'}>
            {ttsPlaying ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}
          </button>
          <button onClick={() => ttsRun(tts.current.pi + 1)} aria-label="Paragraf berikutnya">
            <SkipForward size={20} />
          </button>
          <button
            className="tts-rate"
            onClick={() => {
              const rates = [0.8, 1, 1.2, 1.5]
              const nr = rates[(rates.indexOf(rate) + 1) % rates.length]
              setRate(nr)
              rateRef.current = nr
              if (ttsPlaying) ttsRun(tts.current.pi)
            }}
          >
            {rate}×
          </button>
          <button onClick={closeTts} aria-label="Tutup pemutar">
            <X size={18} />
          </button>
        </div>
      )}

      {/* sheets */}
      <WordSheet
        open={sheet === 'word'}
        onClose={() => {
          setSheet(null)
          flash('lumi-word', null)
        }}
        word={wordHit?.word || ''}
        sentence={wordHit?.sentence || ''}
        book={book}
      />
      <TranslateSheet
        open={sheet === 'translate'}
        onClose={() => setSheet(null)}
        text={tr?.text || ''}
        before={tr?.before}
        book={book}
        initial={tr?.mode || 'rasa'}
        onSaveNote={tr?.sel ? (note) => addHighlight('blue', note, tr.sel) : undefined}
      />
      <CompanionSheet open={sheet === 'companion'} onClose={() => (setSheet(null), setPreset(undefined))} book={book} getContext={getContext} preset={preset} />
      <AppearanceSheet open={sheet === 'appearance'} onClose={() => setSheet(null)} isPdf={isPdf && book.hasOriginal} pdfOriginal={pdfOriginal} setPdfOriginal={setPdfOriginal} />
      <TocSheet
        open={sheet === 'toc'}
        onClose={() => setSheet(null)}
        chapters={content.chapters}
        current={chapter}
        book={book}
        highlights={highlights}
        onGo={(p) => {
          setSheet(null)
          setPdfOriginal(false)
          goChapter(p.chapter, p.hl ? { hl: p.hl } : { pi: p.pi || 0 })
        }}
        onAddBookmark={async () => {
          const a = currentAnchor()
          const pi = 'pi' in a ? a.pi : 0
          const bm = { id: uid(), position: { chapter: st.current.chapter, pi, frac: 0 }, label: (blocks.current[pi] ? textOf(blocks.current[pi]) : '').trim().slice(0, 80), createdAt: Date.now() }
          const bookmarks = [...book.bookmarks, bm]
          setBook({ ...book, bookmarks })
          await Books.patch(book.id, { bookmarks })
          toast('Halaman ditandai', '🔖')
        }}
        onRemoveBookmark={async (bid) => {
          const bookmarks = book.bookmarks.filter((x) => x.id !== bid)
          setBook({ ...book, bookmarks })
          await Books.patch(book.id, { bookmarks })
        }}
      />
      <SearchSheet
        open={sheet === 'search'}
        onClose={() => setSheet(null)}
        chapters={content.chapters}
        onGo={(c, off, len) => {
          setSheet(null)
          setPdfOriginal(false)
          goChapter(c, { offset: off, len })
        }}
      />
      <AmbientSheet open={sheet === 'ambient'} onClose={() => setSheet(null)} current={ambient} setCurrent={setAmbient} />
      <HighlightSheet
        open={sheet === 'highlight'}
        onClose={() => setSheet(null)}
        h={editHl}
        onSave={async (h) => {
          await Highlights.put(h)
          setSheet(null)
          toast('Tersimpan', '✨')
        }}
        onDelete={async (hid) => {
          await Highlights.remove(hid)
          setSheet(null)
        }}
      />
      <ChapterEnd
        open={chEnd}
        title={ch.title}
        nextTitle={content.chapters[chapter + 1]?.title}
        isLast={chapter >= content.chapters.length - 1}
        chapterText={() => plain[chapter]}
        book={book}
        minutesToday={todayMin}
        goal={s.dailyGoal}
        onNext={finishChapter}
        onClose={() => setChEnd(false)}
      />
      {sessionMin > 0 && (
        <SessionEnd
          open={sessionEnd}
          minutes={sessionMin}
          words={Math.round((Math.max(0, book.progress - (sessionStart.current ?? book.progress)) * book.totalChars) / 5.7)}
          book={book}
          onContinue={() => {
            setSessionEnd(false)
            setSessionMin(0)
          }}
          onFinish={() => {
            setSessionEnd(false)
            setSessionMin(0)
            go('', { replace: true })
          }}
        />
      )}
      <Confetti run={confetti} />
    </div>
  )
}
