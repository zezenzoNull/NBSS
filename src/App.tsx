import { lazy, Suspense } from 'react'
import { HashRouter, Link, Route, Routes } from 'react-router-dom'
import HomePage from './pages/HomePage'
import AppLayout from './app/AppLayout'

const AutoRestorePage = lazy(() => import('./pages/AutoRestorePage'))
const StudioPage = lazy(() => import('./pages/StudioPage'))
const VideoJoinerPage = lazy(() => import('./pages/VideoJoinerPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const HelpPage = lazy(() => import('./pages/HelpPage'))

export default function App() {
  return (
    <HashRouter>
      <AppLayout>
        <Suspense fallback={<div role="status" className="p-6 text-muted">Loading…</div>}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/audio/auto" element={<AutoRestorePage />} />
            <Route path="/audio/studio" element={<StudioPage />} />
            <Route path="/video" element={<VideoJoinerPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/help" element={<HelpPage />} />
            <Route path="*" element={<div className="space-y-4"><h1 className="text-3xl font-semibold">Page not found</h1><Link to="/" className="inline-flex min-h-10 items-center text-accent underline">Return home</Link></div>} />
          </Routes>
        </Suspense>
      </AppLayout>
    </HashRouter>
  )
}
