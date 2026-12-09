import { isNativeApp, supportsFileSystemAccess, supportsOPFS } from '../../lib/platform'
import { saveBlob, type SaveResult } from '../../lib/saveFile'
import type { SinkDestination } from './types'

export const outputName = () => `NeeruAI-joined-${new Date().toISOString().replace(/[:.]/g, '-')}.mp4`
export const isE2E = () => new URLSearchParams(window.location.search).get('e2e') === '1'
export async function storageFree(): Promise<number | undefined> {
  try { const e = await navigator.storage?.estimate(); return e?.quota === undefined ? undefined : Math.max(0, e.quota - (e.usage ?? 0)) }
  catch { return undefined }
}
/** Call synchronously from the export click, before awaiting codec probes or quota checks. */
export async function chooseDestination(name: string): Promise<SinkDestination> {
  if (!isE2E() && !isNativeApp() && supportsFileSystemAccess()) {
    const picker = (globalThis as unknown as { showSaveFilePicker: (options: unknown) => Promise<FileSystemFileHandle> }).showSaveFilePicker
    const handle = await picker({ suggestedName: name, types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }] })
    return { kind: 'file', handle }
  }
  if (supportsOPFS()) {
    try { await navigator.storage.getDirectory(); return { kind: 'opfs', name: `swar-video-${crypto.randomUUID()}.mp4` } }
    catch { /* Private browsing / storage policy can expose OPFS but deny access. */ }
  }
  return { kind: 'buffer' }
}
export async function saveVideoBlob(blob: Blob, name: string): Promise<SaveResult> {
  if (!isE2E()) return saveBlob(blob, { suggestedName: name, mimeType: 'video/mp4', accept: { 'video/mp4': ['.mp4'] } })
  // Deterministic download automation. Production always uses the shared platform-aware saver.
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url; link.download = name; document.body.append(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return { method: 'download' }
}
export async function removeTemp(name?: string) {
  if (name) await navigator.storage.getDirectory().then(root => root.removeEntry(name)).catch(() => {})
}
