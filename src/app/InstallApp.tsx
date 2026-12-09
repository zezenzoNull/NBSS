import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { Button } from '../components/ui'

interface InstallEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export default function InstallApp() {
  const [offer, setOffer] = useState<InstallEvent | null>(null)
  const [installing, setInstalling] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const available = (event: Event) => { event.preventDefault(); setOffer(event as InstallEvent) }
    const installed = () => setOffer(null)
    window.addEventListener('beforeinstallprompt', available)
    window.addEventListener('appinstalled', installed)
    return () => {
      window.removeEventListener('beforeinstallprompt', available)
      window.removeEventListener('appinstalled', installed)
    }
  }, [])
  if (!offer && !error) return null
  return <div>
    {offer && <Button disabled={installing} onClick={async () => {
      setInstalling(true)
      setError('')
      try { await offer.prompt(); await offer.userChoice; setOffer(null) }
      catch { setOffer(null); setError('Install was unavailable. Try the browser’s install menu.') }
      finally { setInstalling(false) }
    }}><Download size={18} aria-hidden="true" />{installing ? 'Opening installer…' : 'Install app'}</Button>}
    {error && <p role="status" className="mt-2 text-sm text-muted">{error}</p>}
  </div>
}
