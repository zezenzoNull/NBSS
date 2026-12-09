// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import InstallApp from '../../src/app/InstallApp'
import PwaUpdate from '../../src/app/PwaUpdate'

const { register } = vi.hoisted(() => ({ register: vi.fn() }))
vi.mock('virtual:pwa-register/react', () => ({ useRegisterSW: register }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

it('only offers installation when the browser supplies an install event', async () => {
  render(<InstallApp />)
  expect(screen.queryByRole('button', { name: 'Install app' })).toBeNull()
  const event = new Event('beforeinstallprompt', { cancelable: true })
  const prompt = vi.fn(async () => {})
  Object.assign(event, { prompt, userChoice: Promise.resolve({ outcome: 'accepted' }) })
  act(() => { window.dispatchEvent(event) })
  expect(event.defaultPrevented).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Install app' }))
  await waitFor(() => expect(prompt).toHaveBeenCalledTimes(1))
  await waitFor(() => expect(screen.queryByRole('button')).toBeNull())
})

it('shows an explicit reload toast after an automatic SW update', () => {
  render(<PwaUpdate />)
  expect(screen.queryByLabelText('App update')).toBeNull()
  act(() => { register.mock.calls.at(-1)![0].onNeedReload() })
  expect(screen.getByText('New version available — Reload')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy()
})
