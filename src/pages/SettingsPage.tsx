import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, Notice, formatBytes } from '../components/ui'
import { useTheme, type Theme } from '../app/theme'
import { useSettings, type RestorationPreset, type VideoQuality } from '../app/settings'
import { clearLocalData } from '../app/storage'

const fieldClass = 'min-h-11 w-full rounded-lg border border-border bg-bg px-3 py-2 text-text'
function isBackendUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  } catch { return false }
}

export default function SettingsPage() {
  const { theme, setTheme } = useTheme()
  const { settings, updateSettings } = useSettings()
  const [estimate, setEstimate] = useState<StorageEstimate | null>(null)
  const [storageNote, setStorageNote] = useState(() => typeof navigator.storage?.estimate === 'function' ? 'Checking device storage…' : 'Storage estimates are unavailable in this browser.')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [clearing, setClearing] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    let active = true
    if (!navigator.storage?.estimate) return
    void navigator.storage.estimate().then(value => {
      if (active) { setEstimate(value); setStorageNote('Approximate storage for this app’s origin, including offline assets.') }
    }).catch(() => { if (active) setStorageNote('Could not read a storage estimate.') })
    return () => { active = false }
  }, [])
  const clear = async () => {
    setClearing(true); setError(''); setMessage('')
    try {
      await clearLocalData()
      setMessage('Recent projects and app-private temporary files cleared. Saved Studio projects, their audio, preferences and exported files are kept.')
      if (navigator.storage?.estimate) {
        try { setEstimate(await navigator.storage.estimate()) } catch { setEstimate(null) }
      }
    } catch { setError('Some local data could not be cleared. Close any active processing jobs and try again.') }
    finally { setClearing(false); dialog.current?.close() }
  }
  return <div className="mx-auto max-w-3xl space-y-6">
    <div><h1 className="text-3xl font-semibold tracking-tight">Settings</h1><p className="mt-2 text-muted">Make this studio your own. Preferences save on this device.</p></div>
    <Card className="space-y-5">
      <h2 className="text-xl font-semibold">Appearance & defaults</h2>
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="space-y-2"><span className="block text-sm font-medium">Theme</span><select className={fieldClass} value={theme} onChange={event => setTheme(event.target.value as Theme)}><option value="dark">Dark</option><option value="light">Light</option></select></label>
        <p className="self-end pb-2 text-sm leading-relaxed text-muted">Follows your device appearance until you choose a theme.</p>
        <label className="space-y-2"><span className="block text-sm font-medium">Default restoration preset</span><select className={fieldClass} value={settings.defaultRestorationPreset} onChange={event => updateSettings({ defaultRestorationPreset: event.target.value as RestorationPreset })}><option value="gentle">Gentle</option><option value="balanced">Balanced</option><option value="strong">Strong</option></select></label>
        <label className="space-y-2"><span className="block text-sm font-medium">Default video quality</span><select className={fieldClass} value={settings.defaultVideoQuality} onChange={event => updateSettings({ defaultVideoQuality: event.target.value as VideoQuality })}><option value="small">Small file</option><option value="balanced">Balanced</option><option value="high">High quality</option></select></label>
      </div>
    </Card>
    <Card className="space-y-5">
      <div><h2 className="text-xl font-semibold">Enhanced AI mode <span className="text-sm font-normal text-muted">· Optional</span></h2><p className="mt-2 text-sm leading-relaxed text-muted">Off by default. A separate AI service may receive recordings only with your explicit consent. These settings prepare a future connection; this page makes no network requests.</p></div>
      <label className="block space-y-2"><span className="block text-sm font-medium">Backend URL</span><input type="url" inputMode="url" autoComplete="off" spellCheck={false} className={fieldClass} placeholder="https://your-backend.example" value={settings.aiBackendUrl} aria-describedby="backend-hint" onChange={event => updateSettings({ aiBackendUrl: event.target.value, aiConsent: false })} /></label>
      <p id="backend-hint" className="text-sm text-muted">Use an HTTPS address, or HTTP on localhost for development. Changing the address resets consent.</p>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm leading-relaxed">
        <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-accent" checked={settings.aiConsent} disabled={!isBackendUrl(settings.aiBackendUrl)} onChange={event => updateSettings({ aiConsent: event.target.checked })} />
        <span>I explicitly consent to sending selected recordings to this backend when I choose an AI feature. I understand its operator’s privacy policy applies.</span>
      </label>
      <p className="text-sm text-muted">{settings.aiConsent ? 'Consent saved. AI processing is not connected in this app shell.' : 'AI uploads are disabled. Local tools need no backend.'}</p>
    </Card>
    <Card className="space-y-4">
      <h2 className="text-xl font-semibold">Local storage</h2>
      {estimate && <p className="font-mono text-lg">{formatBytes(estimate.usage ?? 0)} used{estimate.quota !== undefined && <span className="text-sm text-muted"> / {formatBytes(estimate.quota)} available quota</span>}</p>}
      <p className="text-sm text-muted">{storageNote}</p>
      <p className="text-sm leading-relaxed text-muted">Clear recent-project shortcuts and app-private temporary media. Saved Studio projects and audio, source files, downloads, preferences, and the offline app cache are kept. Finish any running exports first.</p>
      <Button onClick={() => dialog.current?.showModal()}>Clear local data</Button>
      {message && <Notice tone="success">{message}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
    </Card>
    <Link to="/help" className="inline-flex min-h-11 items-center rounded-lg text-accent underline underline-offset-4">About & licences</Link>
    <dialog ref={dialog} aria-labelledby="clear-title" aria-describedby="clear-description" onCancel={event => { if (clearing) event.preventDefault() }} className="m-auto max-w-md rounded-2xl border border-border bg-surface p-6 text-text shadow-2xl backdrop:bg-black/70">
      <h2 id="clear-title" className="text-xl font-semibold">Clear local data?</h2>
      <p id="clear-description" className="mt-3 text-sm leading-relaxed text-muted">This permanently removes all recent projects and app-private temporary files for this app. Finish active processing first. Saved Studio projects and their audio are kept. Imported and exported files stay on your device.</p>
      <div className="mt-6 flex flex-wrap justify-end gap-3"><Button autoFocus disabled={clearing} onClick={() => dialog.current?.close()}>Cancel</Button><Button disabled={clearing} className="border border-danger text-text" onClick={() => void clear()}>{clearing ? 'Clearing…' : 'Clear data'}</Button></div>
    </dialog>
  </div>
}
