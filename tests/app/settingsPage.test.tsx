// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import SettingsPage from '../../src/pages/SettingsPage'
import { SETTINGS_KEY } from '../../src/app/settings'
import { clearLocalData } from '../../src/app/storage'

vi.mock('../../src/app/storage', () => ({ clearLocalData: vi.fn(async () => {}) }))
beforeEach(() => {
  localStorage.clear()
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function (this: HTMLDialogElement) { this.setAttribute('open', '') } })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: function (this: HTMLDialogElement) { this.removeAttribute('open') } })
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks() })

it('saves defaults and requires renewed consent after changing the AI endpoint', () => {
  render(<MemoryRouter><SettingsPage /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Default restoration preset'), { target: { value: 'strong' } })
  fireEvent.change(screen.getByLabelText('Default video quality'), { target: { value: 'small' } })
  const consent = screen.getByRole('checkbox') as HTMLInputElement
  expect(consent.disabled).toBe(true)
  fireEvent.change(screen.getByLabelText('Backend URL'), { target: { value: 'https://backend.test' } })
  fireEvent.click(consent)
  expect(consent.checked).toBe(true)
  fireEvent.change(screen.getByLabelText('Backend URL'), { target: { value: 'https://different.test' } })
  expect(consent.checked).toBe(false)
  expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!)).toMatchObject({ defaultRestorationPreset: 'strong', defaultVideoQuality: 'small', aiConsent: false })
})

it('only clears data after the confirmation dialog is accepted', async () => {
  render(<MemoryRouter><SettingsPage /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Clear local data' }))
  expect(screen.getByRole('dialog')).toBeTruthy()
  expect(clearLocalData).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(clearLocalData).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Clear local data' }))
  fireEvent.click(screen.getByRole('button', { name: 'Clear data' }))
  await waitFor(() => expect(clearLocalData).toHaveBeenCalledTimes(1))
  expect(await screen.findByText(/Recent projects and app-private temporary files cleared/)).toBeTruthy()
})
