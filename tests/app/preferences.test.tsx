// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import AppLayout from '../../src/app/AppLayout'
import { initializeTheme, THEME_KEY } from '../../src/app/theme'
import { SETTINGS_KEY, useSettings } from '../../src/app/settings'

vi.mock('virtual:pwa-register/react', () => ({ useRegisterSW: vi.fn() }))
beforeEach(() => {
  localStorage.clear()
  window.dispatchEvent(new StorageEvent('storage', { key: null }))
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('follows OS appearance until the header toggle chooses and persists a theme', () => {
  const media = new EventTarget() as MediaQueryList
  Object.defineProperty(media, 'matches', { value: true, configurable: true })
  vi.stubGlobal('matchMedia', () => media)
  initializeTheme()
  expect(document.documentElement.dataset.theme).toBe('light')
  const mounted = render(<MemoryRouter><AppLayout><h1>Home</h1></AppLayout></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }))
  expect(localStorage.getItem(THEME_KEY)).toBe('dark')
  expect(document.documentElement.dataset.theme).toBe('dark')
  act(() => { media.dispatchEvent(new Event('change')) })
  expect(document.documentElement.dataset.theme).toBe('dark')
  mounted.unmount()
  render(<MemoryRouter><AppLayout>Reloaded</AppLayout></MemoryRouter>)
  expect(screen.getByRole('button', { name: 'Switch to light theme' })).toBeTruthy()
})

it('persists typed settings and updates all hook consumers', () => {
  const first = renderHook(() => useSettings())
  const second = renderHook(() => useSettings())
  expect(first.result.current.settings.aiConsent).toBe(false)
  act(() => first.result.current.updateSettings({ defaultRestorationPreset: 'gentle', defaultVideoQuality: 'high', aiBackendUrl: 'https://example.test', aiConsent: true }))
  expect(second.result.current.settings.defaultRestorationPreset).toBe('gentle')
  expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!)).toMatchObject({ defaultVideoQuality: 'high', aiConsent: true })
  first.unmount(); second.unmount()
  const remounted = renderHook(() => useSettings())
  expect(remounted.result.current.settings.defaultVideoQuality).toBe('high')
})

it('recovers safely from malformed or unrecognized stored settings', () => {
  localStorage.setItem(SETTINGS_KEY, '{broken')
  const malformed = renderHook(() => useSettings())
  expect(malformed.result.current.settings.defaultVideoQuality).toBe('balanced')
  malformed.unmount()
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ defaultVideoQuality: 'extreme', aiConsent: 'yes' }))
  const invalid = renderHook(() => useSettings())
  expect(invalid.result.current.settings.defaultVideoQuality).toBe('balanced')
  expect(invalid.result.current.settings.aiConsent).toBe(false)
})

it('keeps settings usable for this session when localStorage writes are denied', () => {
  const hook = renderHook(() => useSettings())
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Blocked') })
  act(() => hook.result.current.updateSettings({ defaultVideoQuality: 'small' }))
  expect(hook.result.current.settings.defaultVideoQuality).toBe('small')
})
