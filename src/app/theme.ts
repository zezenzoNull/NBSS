import { useSyncExternalStore } from 'react'

export type Theme = 'dark' | 'light'
export const THEME_KEY = 'swar.theme'
const listeners = new Set<() => void>()
let chosenTheme: Theme | undefined
let media: MediaQueryList | undefined
let initialized = false

function readChoice(): Theme | undefined {
  if (chosenTheme) return chosenTheme
  try {
    const value = localStorage.getItem(THEME_KEY)
    return value === 'light' || value === 'dark' ? value : undefined
  } catch { return chosenTheme }
}

function getTheme(): Theme {
  return readChoice() ?? (media?.matches ? 'light' : 'dark')
}

function applyTheme() {
  const theme = getTheme()
  document.documentElement.dataset.theme = theme
  document.documentElement.style.colorScheme = theme
  listeners.forEach(listener => listener())
}

/** Call before mounting React; no stored choice means follow the OS, falling back to dark. */
export function initializeTheme() {
  if (initialized || typeof window === 'undefined') return
  initialized = true
  media = window.matchMedia?.('(prefers-color-scheme: light)')
  media?.addEventListener('change', applyTheme)
  window.addEventListener('storage', event => {
    if (event.key === THEME_KEY || event.key === null) {
      chosenTheme = undefined
      applyTheme()
    }
  })
  applyTheme()
}

export function setTheme(theme: Theme) {
  chosenTheme = theme
  try { localStorage.setItem(THEME_KEY, theme) } catch { /* Keep the choice for this session. */ }
  applyTheme()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getTheme, () => 'dark' as Theme)
  return { theme, setTheme, toggleTheme: () => setTheme(theme === 'dark' ? 'light' : 'dark') }
}
