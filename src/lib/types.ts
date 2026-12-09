export type BookFormat = 'epub' | 'pdf' | 'txt' | 'md' | 'html' | 'docx' | 'fb2' | 'cbz'

export type BookStatus = 'new' | 'reading' | 'next' | 'finished'

export interface Position {
  chapter: number
  /** index of the anchor block (paragraph) inside the chapter */
  pi: number
  /** 0..1 progress inside the chapter */
  frac: number
}

export interface BookMeta {
  id: string
  title: string
  author: string
  format: BookFormat
  language?: string
  addedAt: number
  lastOpenedAt?: number
  finishedAt?: number
  cover?: Blob
  color: string
  status: BookStatus
  collectionIds: string[]
  progress: number
  position: Position
  totalChars: number
  chapterCount: number
  /** seconds */
  timeSpent: number
  fileSize: number
  /** reading-ease grade, lower = easier (approx. US grade level) */
  difficulty?: number
  isComic?: boolean
  hasOriginal: boolean
  bookmarks: Bookmark[]
}

export interface Bookmark {
  id: string
  position: Position
  label: string
  createdAt: number
}

export interface Chapter {
  title: string
  html: string
  chars: number
}

export interface BookContent {
  id: string
  chapters: Chapter[]
  assets: Record<string, Blob>
}

export type HighlightColor = 'yellow' | 'pink' | 'green' | 'blue' | 'purple'

export interface Highlight {
  id: string
  bookId: string
  chapter: number
  start: number
  end: number
  text: string
  color: HighlightColor
  note?: string
  createdAt: number
}

export interface VocabItem {
  id: string
  word: string
  lemma: string
  meaning: string
  simple?: string
  ipa?: string
  pos?: string
  nuance?: string
  sentence: string
  bookId?: string
  bookTitle?: string
  createdAt: number
  // spaced repetition (SM-2 lite)
  due: number
  interval: number
  ease: number
  reps: number
  lapses: number
}

export interface ReadingSession {
  id: string
  bookId: string
  /** local date YYYY-MM-DD */
  date: string
  start: number
  end: number
  seconds: number
  chars: number
}

export interface Collection {
  id: string
  name: string
  emoji: string
  color: string
  createdAt: number
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  at: number
}

export interface ChatThread {
  bookId: string
  messages: ChatMessage[]
}
