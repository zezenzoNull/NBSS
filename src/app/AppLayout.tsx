import { useEffect, useRef, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, House, Moon, Sun } from 'lucide-react'
import { Button } from '../components/ui'
import { useTheme } from './theme'
import InstallApp from './InstallApp'
import PwaUpdate from './PwaUpdate'

const titles: Record<string, string> = {
  '/': 'Home', '/audio/auto': 'Automatic Restoration', '/audio/studio': 'Advanced Studio',
  '/video': 'Video Joiner', '/settings': 'Settings', '/help': 'Help & licences',
}

export default function AppLayout({ children }: { children: ReactNode }) {
  const { theme, toggleTheme } = useTheme()
  const location = useLocation()
  const navigate = useNavigate()
  const previousPath = useRef(location.pathname)
  useEffect(() => {
    document.title = `${titles[location.pathname] ?? 'Page not found'} · NeeruAI`
    if (previousPath.current !== location.pathname) {
      document.getElementById('main')?.focus()
      previousPath.current = location.pathname
    }
  }, [location.pathname])
  if (location.pathname === '/audio/studio') {
    return <><main id="main" tabIndex={-1}>{children}</main><PwaUpdate /></>
  }
  return <div className="min-h-full bg-bg text-text">
    <a href="#main" onClick={event => {
      event.preventDefault()
      document.getElementById('main')?.focus()
    }} className="fixed top-2 left-2 z-50 -translate-y-24 rounded-lg bg-accent px-4 py-3 text-accent-fg focus:translate-y-0">Skip to content</a>
    <header className="border-b border-border bg-surface/90">
      <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:min-h-20 sm:px-6">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {location.pathname !== '/' && <Button variant="ghost" aria-label="Go back" className="px-2" onClick={() => {
            if (Number(window.history.state?.idx ?? 0) > 0) void navigate(-1)
            else void navigate('/')
          }}><ArrowLeft size={20} aria-hidden="true" /></Button>}
          <Link to="/" aria-label="NeeruAI home" className="flex min-h-11 items-center gap-2 rounded-lg font-semibold tracking-tight sm:gap-3 sm:text-xl">
            <img src={`${import.meta.env.BASE_URL}logo.svg`} width="36" height="36" alt="" />
            <span>NeeruAI</span>
          </Link>
        </div>
        <nav aria-label="Main navigation" className="flex items-center gap-1 sm:gap-2">
          {location.pathname !== '/' && <Link to="/" aria-label="Home" className="inline-flex h-11 w-11 items-center justify-center rounded-lg hover:bg-surface-2"><House size={20} aria-hidden="true" /></Link>}
          <Button variant="ghost" className="px-2" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} onClick={toggleTheme}>
            {theme === 'dark' ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
          </Button>
        </nav>
      </div>
    </header>
    <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">{children}</main>
    <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-border px-4 py-6 text-sm text-muted sm:px-6">
      <p>NeeruAI · by Ujjwal. Made for the recordings worth keeping.</p>
      <div className="flex flex-wrap items-center gap-4">
        <InstallApp />
        <Link to="/settings" className="inline-flex min-h-10 items-center rounded hover:text-text">Settings</Link>
        <Link to="/help" className="inline-flex min-h-10 items-center rounded hover:text-text">Help & licences</Link>
      </div>
    </footer>
    <PwaUpdate />
  </div>
}
