// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import HomePage from '../../src/pages/HomePage'
import { takePendingFiles } from '../../src/app/pendingFiles'

vi.mock('../../src/app/recentProjects', () => ({ listRecent: vi.fn(async () => []), removeRecent: vi.fn() }))
beforeEach(() => { window.history.replaceState(null, '', '/') })
afterEach(cleanup)

function home() {
  return render(<HashRouter><Routes>
    <Route path="/" element={<HomePage />} />
    <Route path="/audio/auto" element={<h1>Audio destination</h1>} />
    <Route path="/audio/studio" element={<h1>Studio destination</h1>} />
    <Route path="/video" element={<h1>Video destination</h1>} />
  </Routes></HashRouter>)
}

it('renders both tools with the three working hash links and an empty state', async () => {
  home()
  expect(screen.getByRole('heading', { name: 'Audio Restoration' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Video Joiner' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Automatic Restoration' }).getAttribute('href')).toBe('#/audio/auto')
  expect(screen.getByRole('link', { name: 'Advanced Studio' }).getAttribute('href')).toBe('#/audio/studio')
  expect(screen.getByRole('link', { name: 'Merge Videos' }).getAttribute('href')).toBe('#/video')
  expect(await screen.findByText('A fresh start')).toBeTruthy()
  fireEvent.click(screen.getByRole('link', { name: 'Advanced Studio' }))
  expect(await screen.findByText('Studio destination')).toBeTruthy()
})

it.each([
  ['audio/wav', 'song.wav', 'auto', 'Audio destination'],
  ['audio/mp4', 'song.mp4', 'auto', 'Audio destination'],
  ['video/mp4', 'clip.mp4', 'video', 'Video destination'],
] as const)('hands off %s files once and navigates to the tool', async (type, name, kind, destination) => {
  home()
  const file = new File(['source'], name, { type })
  fireEvent.change(screen.getByLabelText('Import audio or video files'), { target: { files: [file] } })
  expect(await screen.findByText(destination)).toBeTruthy()
  expect(takePendingFiles(kind)).toEqual([file])
  expect(takePendingFiles(kind)).toEqual([])
})

it('explains mixed imports without losing files into an unrelated tool', async () => {
  home()
  fireEvent.change(screen.getByLabelText('Import audio or video files'), { target: { files: [new File([''], 'a.wav', { type: 'audio/wav' }), new File([''], 'v.mp4', { type: 'video/mp4' })] } })
  expect(await screen.findByText('Choose audio files or video clips together, then import again.')).toBeTruthy()
  expect(window.location.hash).toBe('')
})
