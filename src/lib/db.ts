import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type {
  BookContent,
  BookMeta,
  ChatThread,
  Collection,
  Highlight,
  ReadingSession,
  VocabItem,
} from './types'

interface LumiDB extends DBSchema {
  books: { key: string; value: BookMeta }
  contents: { key: string; value: BookContent }
  files: { key: string; value: { id: string; blob: Blob; name: string } }
  highlights: { key: string; value: Highlight; indexes: { byBook: string } }
  vocab: { key: string; value: VocabItem; indexes: { byDue: number } }
  sessions: { key: string; value: ReadingSession; indexes: { byDate: string; byBook: string } }
  collections: { key: string; value: Collection }
  chats: { key: string; value: ChatThread }
  cache: { key: string; value: { key: string; value: unknown; at: number } }
}

let dbp: Promise<IDBPDatabase<LumiDB>> | null = null

export function db() {
  if (!dbp) {
    dbp = openDB<LumiDB>('lumi', 1, {
      upgrade(d) {
        d.createObjectStore('books', { keyPath: 'id' })
        d.createObjectStore('contents', { keyPath: 'id' })
        d.createObjectStore('files', { keyPath: 'id' })
        d.createObjectStore('highlights', { keyPath: 'id' }).createIndex('byBook', 'bookId')
        d.createObjectStore('vocab', { keyPath: 'id' }).createIndex('byDue', 'due')
        const s = d.createObjectStore('sessions', { keyPath: 'id' })
        s.createIndex('byDate', 'date')
        s.createIndex('byBook', 'bookId')
        d.createObjectStore('collections', { keyPath: 'id' })
        d.createObjectStore('chats', { keyPath: 'bookId' })
        d.createObjectStore('cache', { keyPath: 'key' })
      },
    })
    if (navigator.storage?.persist) navigator.storage.persist().catch(() => {})
  }
  return dbp
}

/* ------------------------------------------------------------------ */
/* Tiny change-notification bus so screens can re-query live           */
/* ------------------------------------------------------------------ */
type Topic = 'books' | 'highlights' | 'vocab' | 'sessions' | 'collections' | 'chats'
const listeners = new Map<Topic, Set<() => void>>()
export function subscribe(topic: Topic, fn: () => void) {
  if (!listeners.has(topic)) listeners.set(topic, new Set())
  listeners.get(topic)!.add(fn)
  return () => listeners.get(topic)!.delete(fn)
}
export function emit(topic: Topic) {
  listeners.get(topic)?.forEach((fn) => fn())
}

/* ------------------------------------------------------------------ */
export const Books = {
  async all() {
    return (await db()).getAll('books')
  },
  async get(id: string) {
    return (await db()).get('books', id)
  },
  async put(b: BookMeta) {
    await (await db()).put('books', b)
    emit('books')
  },
  async patch(id: string, patch: Partial<BookMeta>) {
    const d = await db()
    const b = await d.get('books', id)
    if (!b) return
    const next = { ...b, ...patch }
    await d.put('books', next)
    emit('books')
    return next
  },
  async remove(id: string) {
    const d = await db()
    const tx = d.transaction(['books', 'contents', 'files', 'highlights', 'chats'], 'readwrite')
    await tx.objectStore('books').delete(id)
    await tx.objectStore('contents').delete(id)
    await tx.objectStore('files').delete(id)
    await tx.objectStore('chats').delete(id)
    const hs = await tx.objectStore('highlights').index('byBook').getAllKeys(id)
    for (const k of hs) await tx.objectStore('highlights').delete(k)
    await tx.done
    emit('books')
    emit('highlights')
  },
}

export const Contents = {
  async get(id: string) {
    return (await db()).get('contents', id)
  },
  async put(c: BookContent) {
    await (await db()).put('contents', c)
  },
}

export const Files = {
  async get(id: string) {
    return (await db()).get('files', id)
  },
  async put(id: string, blob: Blob, name: string) {
    await (await db()).put('files', { id, blob, name })
  },
}

export const Highlights = {
  async forBook(bookId: string) {
    return (await db()).getAllFromIndex('highlights', 'byBook', bookId)
  },
  async all() {
    return (await db()).getAll('highlights')
  },
  async put(h: Highlight) {
    await (await db()).put('highlights', h)
    emit('highlights')
  },
  async remove(id: string) {
    await (await db()).delete('highlights', id)
    emit('highlights')
  },
}

export const Vocab = {
  async all() {
    return (await db()).getAll('vocab')
  },
  async put(v: VocabItem) {
    await (await db()).put('vocab', v)
    emit('vocab')
  },
  async remove(id: string) {
    await (await db()).delete('vocab', id)
    emit('vocab')
  },
}

export const Sessions = {
  async all() {
    return (await db()).getAll('sessions')
  },
  async put(s: ReadingSession) {
    await (await db()).put('sessions', s)
    emit('sessions')
  },
}

export const Collections = {
  async all() {
    return (await db()).getAll('collections')
  },
  async put(c: Collection) {
    await (await db()).put('collections', c)
    emit('collections')
  },
  async remove(id: string) {
    await (await db()).delete('collections', id)
    const books = await Books.all()
    for (const b of books) {
      if (b.collectionIds.includes(id)) {
        await Books.patch(b.id, { collectionIds: b.collectionIds.filter((c) => c !== id) })
      }
    }
    emit('collections')
  },
}

export const Chats = {
  async get(bookId: string) {
    return (await db()).get('chats', bookId)
  },
  async put(t: ChatThread) {
    await (await db()).put('chats', t)
    emit('chats')
  },
}

export const Cache = {
  async get<T>(key: string): Promise<T | undefined> {
    const r = await (await db()).get('cache', key)
    return r?.value as T | undefined
  },
  async set(key: string, value: unknown) {
    await (await db()).put('cache', { key, value, at: Date.now() })
  },
}

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}
