import { useSyncExternalStore } from 'react'

export type Route =
  | { name: 'home' }
  | { name: 'library' }
  | { name: 'book'; id: string }
  | { name: 'read'; id: string }
  | { name: 'vocab' }
  | { name: 'review' }
  | { name: 'stats' }
  | { name: 'settings' }
  | { name: 'story' }

export function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('?')[0].split('/')
  switch (parts[0]) {
    case 'library':
      return { name: 'library' }
    case 'book':
      return { name: 'book', id: parts[1] }
    case 'read':
      return { name: 'read', id: parts[1] }
    case 'vocab':
      return { name: 'vocab' }
    case 'review':
      return { name: 'review' }
    case 'stats':
      return { name: 'stats' }
    case 'settings':
      return { name: 'settings' }
    case 'story':
      return { name: 'story' }
    default:
      return { name: 'home' }
  }
}

export function hashQuery() {
  return new URLSearchParams(location.hash.split('?')[1] || '')
}

function sub(f: () => void) {
  window.addEventListener('hashchange', f)
  return () => window.removeEventListener('hashchange', f)
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(sub, () => location.hash)
  return parse(hash)
}

type VTDoc = Document & { startViewTransition?: (cb: () => void) => unknown }

export function go(path: string, opts: { replace?: boolean } = {}) {
  const apply = () => {
    if (opts.replace) location.replace('#/' + path)
    else location.hash = '#/' + path
  }
  const d = document as VTDoc
  if (d.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    d.startViewTransition(apply)
  } else apply()
}

export function back(fallback = '') {
  if (history.length > 1) history.back()
  else go(fallback, { replace: true })
}
