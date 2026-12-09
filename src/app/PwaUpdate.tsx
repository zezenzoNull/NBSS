import { useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button } from '../components/ui'

export default function PwaUpdate() {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  useRegisterSW({
    // v2 lets autoUpdate activate the SW while the user chooses when to reload.
    onNeedReload() { setReady(true) },
    onNeedRefresh() { setReady(true) },
  })
  if (!ready) return null
  return <aside role="status" aria-label="App update" className="fixed right-4 bottom-4 left-4 z-50 mx-auto flex max-w-lg flex-wrap items-center justify-between gap-3 rounded-xl border border-accent bg-surface p-4 shadow-2xl">
    <span>New version available — Reload</span>
    <Button variant="primary" onClick={() => {
      try { window.location.reload() }
      catch { setError('Could not reload. Refresh this page when your work is saved.') }
    }}>Reload</Button>
    <p className="w-full text-sm text-muted">Save your work before reloading.{error && ` ${error}`}</p>
  </aside>
}
