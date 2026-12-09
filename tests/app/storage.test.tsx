// @vitest-environment jsdom
import { clearLocalData } from '../../src/app/storage'
import { clearRecent } from '../../src/app/recentProjects'

vi.mock('../../src/app/recentProjects', () => ({ clearRecent: vi.fn(async () => {}) }))
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks() })

it('removes OPFS entries recursively and clears recents without touching user files or preferences', async () => {
  const removeEntry = vi.fn(async () => {})
  const directory = { keys: async function* () { yield 'temp-video'; yield 'temp-audio'; yield 'swar-studio-source'; yield 'swar-studio-clipboard' }, removeEntry }
  vi.stubGlobal('indexedDB', {})
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { getDirectory: async () => directory } })
  localStorage.setItem('swar.theme', 'light')
  await clearLocalData()
  expect(removeEntry.mock.calls).toEqual([['temp-video', { recursive: true }], ['temp-audio', { recursive: true }]])
  expect(clearRecent).toHaveBeenCalledTimes(1)
  expect(localStorage.getItem('swar.theme')).toBe('light')
})
