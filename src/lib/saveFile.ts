// Cross-platform "save this file to the user's device".
// - Android app (Capacitor): writes to Documents via @capacitor/filesystem in chunks, then offers Share.
//   (A native MediaStore plugin for large video files is planned; see docs/ARCHITECTURE.md.)
// - Browsers with File System Access API: native "Save as" dialog (user picks destination).
// - Everything else: <a download> fallback.
import { isNativeApp, supportsFileSystemAccess } from './platform'

export interface SaveOptions {
  suggestedName: string
  mimeType: string
  /** e.g. { 'audio/wav': ['.wav'] } for the save picker */
  accept?: Record<string, string[]>
  description?: string
}

export type SaveResult = { method: 'picker' | 'download' | 'native'; location?: string } | { method: 'cancelled' }

/**
 * Ask the user for a writable destination up-front (only possible with File System Access API).
 * Use this BEFORE long exports so the encoder can stream straight to disk instead of RAM.
 * Returns null if unsupported or the user cancelled.
 */
export async function pickWritableFile(opts: SaveOptions): Promise<FileSystemWritableFileStream | null> {
  if (!supportsFileSystemAccess() || isNativeApp()) return null
  try {
    const picker = (globalThis as unknown as {
      showSaveFilePicker: (o: unknown) => Promise<FileSystemFileHandle>
    }).showSaveFilePicker
    const handle = await picker({
      suggestedName: opts.suggestedName,
      types: opts.accept ? [{ description: opts.description ?? 'File', accept: opts.accept }] : undefined,
    })
    return await handle.createWritable()
  } catch (e) {
    if ((e as DOMException)?.name === 'AbortError') return null
    throw e
  }
}

export async function saveBlob(blob: Blob, opts: SaveOptions): Promise<SaveResult> {
  if (isNativeApp()) return saveNative(blob, opts)
  if (supportsFileSystemAccess()) {
    const w = await pickWritableFile(opts)
    if (!w) return { method: 'cancelled' }
    await w.write(blob)
    await w.close()
    return { method: 'picker' }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = opts.suggestedName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return { method: 'download' }
}

async function saveNative(blob: Blob, opts: SaveOptions): Promise<SaveResult> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  const path = `SwarStudio/${opts.suggestedName}`
  const CHUNK = 4 * 1024 * 1024 // base64 bridge: keep chunks modest to bound memory
  let first = true
  for (let off = 0; off < blob.size || first; off += CHUNK) {
    const data = await blobToBase64(blob.slice(off, off + CHUNK))
    if (first) {
      await Filesystem.writeFile({ path, data, directory: Directory.Documents, recursive: true })
      first = false
    } else {
      await Filesystem.appendFile({ path, data, directory: Directory.Documents })
    }
    if (blob.size === 0) break
  }
  const { uri } = await Filesystem.getUri({ path, directory: Directory.Documents })
  try {
    const { Share } = await import('@capacitor/share')
    await Share.share({ title: opts.suggestedName, url: uri })
  } catch { /* user dismissed share sheet; file is still saved */ }
  return { method: 'native', location: `Documents/${path}` }
}

function blobToBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '')
    r.onerror = () => reject(r.error)
    r.readAsDataURL(b)
  })
}
