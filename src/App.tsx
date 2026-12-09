import { lazy, Suspense, useEffect } from 'react'
import { BarChart3, BookOpen, Home as HomeIcon, Languages, Plus } from 'lucide-react'
import { go, useRoute, type Route } from './lib/router'
import { useSettings } from './lib/store'
import { tap } from './lib/native'
import { ImporterHost, openImporter } from './components/Importer'
import { Toasts } from './components/ui'
import { Mascot } from './components/Mascot'
import Home from './screens/Home'
import Library from './screens/Library'
import Onboarding from './screens/Onboarding'

const BookDetail = lazy(() => import('./screens/BookDetail'))
const Reader = lazy(() => import('./screens/reader/Reader'))
const VocabScreen = lazy(() => import('./screens/Vocab'))
const Review = lazy(() => import('./screens/Review'))
const Stats = lazy(() => import('./screens/Stats'))
const SettingsScreen = lazy(() => import('./screens/Settings'))
const Story = lazy(() => import('./screens/Story'))

const TABS: { route: Route['name']; path: string; label: string; icon: typeof HomeIcon }[] = [
  { route: 'home', path: '', label: 'Beranda', icon: HomeIcon },
  { route: 'library', path: 'library', label: 'Rak', icon: BookOpen },
  { route: 'vocab', path: 'vocab', label: 'Kata', icon: Languages },
  { route: 'stats', path: 'stats', label: 'Statistik', icon: BarChart3 },
]

function BottomNav({ active }: { active: Route['name'] }) {
  return (
    <nav className="bottom-nav">
      {TABS.slice(0, 2).map((t) => (
        <NavBtn key={t.route} t={t} active={active === t.route} />
      ))}
      <button
        className="nav-add"
        aria-label="Tambah buku"
        onClick={() => {
          tap('medium')
          openImporter()
        }}
      >
        <Plus size={30} strokeWidth={3} />
      </button>
      {TABS.slice(2).map((t) => (
        <NavBtn key={t.route} t={t} active={active === t.route} />
      ))}
    </nav>
  )
}

function NavBtn({ t, active }: { t: (typeof TABS)[number]; active: boolean }) {
  const Icon = t.icon
  return (
    <button
      className={`nav-btn ${active ? 'active' : ''}`}
      onClick={() => {
        tap()
        go(t.path)
      }}
    >
      <Icon size={22} strokeWidth={2.4} />
      <span>{t.label}</span>
    </button>
  )
}

function Loading() {
  return (
    <div className="screen-loading">
      <Mascot shape="blob" color="#FFD93B" mood="think" size={120} />
    </div>
  )
}

export default function App() {
  const route = useRoute()
  const settings = useSettings()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route.name])

  if (!settings.onboarded) return <Onboarding />

  const showNav = ['home', 'library', 'vocab', 'stats'].includes(route.name)
  let screen
  switch (route.name) {
    case 'home':
      screen = <Home />
      break
    case 'library':
      screen = <Library />
      break
    case 'book':
      screen = <BookDetail id={route.id} key={route.id} />
      break
    case 'read':
      screen = <Reader id={route.id} key={route.id} />
      break
    case 'vocab':
      screen = <VocabScreen />
      break
    case 'review':
      screen = <Review />
      break
    case 'stats':
      screen = <Stats />
      break
    case 'settings':
      screen = <SettingsScreen />
      break
    case 'story':
      screen = <Story />
      break
  }

  return (
    <div className={`app route-${route.name}`}>
      <Suspense fallback={<Loading />}>{screen}</Suspense>
      {showNav && <BottomNav active={route.name} />}
      <ImporterHost />
      <Toasts />
    </div>
  )
}
