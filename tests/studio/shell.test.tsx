// @vitest-environment jsdom
import { render, screen, cleanup } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import StudioPage from '../../src/pages/StudioPage'
vi.mock('../../src/features/studio/storage', () => ({
  listProjects: async () => [],
  saveProject: async () => {},
  readProject: async () => {
    throw new Error('missing')
  },
}))
afterEach(cleanup)
it('renders the classic landing shell and implemented menus without a worker', async () => {
  render(
    <MemoryRouter>
      <StudioPage />
    </MemoryRouter>
  )
  expect(screen.getByRole('navigation', { name: 'Studio menus' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Open recording…' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Tools', exact: true })).toBeTruthy()
  expect(screen.getByText('Swar Studio - [Untitled]')).toBeTruthy()
  expect(screen.queryByText('Studio (coming soon)')).toBeNull()
})
