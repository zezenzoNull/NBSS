import { useSyncExternalStore } from 'react'

export type RestorationPreset = 'gentle' | 'balanced' | 'strong'
export type VideoQuality = 'small' | 'balanced' | 'high'
export interface Settings {
  defaultRestorationPreset: RestorationPreset
  defaultVideoQuality: VideoQuality
  aiBackendUrl: string
  aiConsent: boolean
}

export const SETTINGS_KEY = 'swar.settings'
export const defaultSettings: Readonly<Settings> = {
  defaultRestorationPreset: 'balanced', defaultVideoQuality: 'balanced',
  aiBackendUrl: '', aiConsent: false,
}
let snapshot: Settings = { ...defaultSettings }
let previousRaw: string | null | undefined
const listeners = new Set<() => void>()

function readSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (raw !== previousRaw) {
      previousRaw = raw
      let value: Partial<Settings> | null = null
      try { value = JSON.parse(raw ?? '{}') as Partial<Settings> | null } catch { /* Restore safe defaults. */ }
      snapshot = {
        defaultRestorationPreset: ['gentle', 'balanced', 'strong'].includes(value?.defaultRestorationPreset ?? '')
          ? value!.defaultRestorationPreset! : 'balanced',
        defaultVideoQuality: ['small', 'balanced', 'high'].includes(value?.defaultVideoQuality ?? '')
          ? value!.defaultVideoQuality! : 'balanced',
        aiBackendUrl: typeof value?.aiBackendUrl === 'string' ? value.aiBackendUrl : '',
        aiConsent: value?.aiConsent === true,
      }
    }
  } catch { /* Use session settings if storage is blocked or malformed. */ }
  return snapshot
}

export function updateSettings(update: Partial<Settings>) {
  snapshot = { ...readSettings(), ...update }
  const raw = JSON.stringify(snapshot)
  try { localStorage.setItem(SETTINGS_KEY, raw); previousRaw = raw } catch { /* Session-only fallback. */ }
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === SETTINGS_KEY || event.key === null) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => { listeners.delete(listener); window.removeEventListener('storage', onStorage) }
}

export function useSettings() {
  const settings = useSyncExternalStore(subscribe, readSettings, () => defaultSettings)
  return { settings, updateSettings }
}
