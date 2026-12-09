import { Books, Contents, Files, uid } from '../db'
import { colorFromCover, colorFromString } from '../color'
import { readingGrade } from '../readability'
import type { BookFormat, BookMeta, Chapter } from '../types'
import { chunkLong, textLength } from './sanitize'

export interface ParsedBook {
  title: string
  author: string
  language?: string
  cover?: Blob
  chapters: { title: string; html: string }[]
  assets: Record<string, Blob>
  scanned?: boolean
  comic?: boolean
}

export const ACCEPT = '.epub,.pdf,.txt,.md,.markdown,.html,.htm,.xhtml,.docx,.fb2,.cbz,.zip'

export function detectFormat(name: string, type: string): BookFormat | null {
  const ext = name.split('.').pop()?.toLowerCase() || ''
  if (ext === 'epub' || type === 'application/epub+zip') return 'epub'
  if (ext === 'pdf' || type === 'application/pdf') return 'pdf'
  if (ext === 'md' || ext === 'markdown') return 'md'
  if (ext === 'txt' || type === 'text/plain') return 'txt'
  if (['html', 'htm', 'xhtml'].includes(ext)) return 'html'
  if (ext === 'docx') return 'docx'
  if (ext === 'fb2') return 'fb2'
  if (ext === 'cbz' || ext === 'zip') return 'cbz'
  return null
}

async function decodeText(buf: ArrayBuffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    return new TextDecoder('windows-1252').decode(buf)
  }
}

export async function importFile(file: File, onProgress?: (p: number, label: string) => void): Promise<BookMeta> {
  const format = detectFormat(file.name, file.type)
  if (!format) throw new Error(`Format "${file.name.split('.').pop()}" belum didukung`)
  onProgress?.(0.02, 'Membuka file…')
  const buf = await file.arrayBuffer()
  let parsed: ParsedBook
  const prog = (p: number) => onProgress?.(0.05 + p * 0.85, 'Membaca halaman…')
  switch (format) {
    case 'epub': {
      const { parseEpub } = await import('./epub')
      parsed = await parseEpub(buf, prog)
      break
    }
    case 'pdf': {
      const { parsePdf } = await import('./pdf')
      parsed = await parsePdf(buf, prog)
      break
    }
    case 'txt': {
      const { parseTxt } = await import('./text')
      parsed = parseTxt(await decodeText(buf), file.name)
      break
    }
    case 'md': {
      const { parseMarkdown } = await import('./text')
      parsed = parseMarkdown(await decodeText(buf), file.name)
      break
    }
    case 'html': {
      const { parseHtmlDoc } = await import('./text')
      parsed = parseHtmlDoc(await decodeText(buf), file.name)
      break
    }
    case 'docx': {
      const { parseDocx } = await import('./other')
      parsed = await parseDocx(buf, file.name)
      break
    }
    case 'fb2': {
      const { parseFb2 } = await import('./other')
      parsed = parseFb2(await decodeText(buf), file.name)
      break
    }
    case 'cbz': {
      const { parseCbz } = await import('./other')
      parsed = await parseCbz(buf, file.name)
      break
    }
  }
  onProgress?.(0.92, 'Merapikan rak…')
  return saveParsed(parsed, format, file, buf.byteLength)
}

export async function saveParsed(parsed: ParsedBook, format: BookFormat, file: Blob & { name?: string }, size: number) {
  const { prettyName } = await import('./text')
  const id = uid()
  const chs: Chapter[] = (parsed.comic ? parsed.chapters : chunkLong(parsed.chapters)).map((c) => ({
    title: c.title,
    html: c.html,
    chars: textLength(c.html),
  }))
  const totalChars = chs.reduce((s, c) => s + c.chars, 0)
  const sample = chs
    .map((c) => c.html.replace(/<[^>]+>/g, ' '))
    .join(' ')
    .slice(0, 30000)
  const title = parsed.title || prettyName(file.name || 'Buku')
  const color = parsed.cover ? await colorFromCover(parsed.cover).catch(() => colorFromString(title)) : colorFromString(title)

  const meta: BookMeta = {
    id,
    title,
    author: parsed.author || 'Penulis tidak diketahui',
    format,
    language: parsed.language,
    addedAt: Date.now(),
    cover: parsed.cover,
    color,
    status: 'new',
    collectionIds: [],
    progress: 0,
    position: { chapter: 0, pi: 0, frac: 0 },
    totalChars,
    chapterCount: chs.length,
    timeSpent: 0,
    fileSize: size,
    difficulty: parsed.comic || totalChars < 200 ? undefined : readingGrade(sample),
    isComic: parsed.comic,
    hasOriginal: format === 'pdf',
    bookmarks: [],
  }
  await Contents.put({ id, chapters: chs, assets: parsed.assets })
  if (format === 'pdf') await Files.put(id, file, file.name || 'book.pdf')
  await Books.put(meta)
  return meta
}
