import { lazy, Suspense } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import HomePage from './pages/HomePage'

const AutoRestorePage = lazy(() => import('./pages/AutoRestorePage'))
const StudioPage = lazy(() => import('./pages/StudioPage'))
const VideoJoinerPage = lazy(() => import('./pages/VideoJoinerPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const HelpPage = lazy(() => import('./pages/HelpPage'))

export default function App() {
  return (
    <HashRouter>
      <Suspense fallback={<div className="p-6 text-muted">Loading…</div>}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/audio/auto" element={<AutoRestorePage />} />
          <Route path="/audio/studio" element={<StudioPage />} />
          <Route path="/video" element={<VideoJoinerPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/help" element={<HelpPage />} />
        </Routes>
      </Suspense>
    </HashRouter>
  )
}
