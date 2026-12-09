import { openDB } from 'idb'
import type { AudioData } from '../audio/dsp/types'
import { supportsOPFS } from '../../lib/platform'
import { parseProject, serializeProject, type Project, type SourceRef } from './project'

const database = () =>
  openDB('swar-studio-v1', 1, {
    upgrade(db) {
      db.createObjectStore('projects', { keyPath: 'id' })
      db.createObjectStore('pcm')
    },
  })
export async function saveProject(project: Project): Promise<void> {
  await (await database()).put('projects', JSON.parse(serializeProject(project)))
}
export async function listProjects(): Promise<Project[]> {
  return ((await (await database()).getAll('projects')) as Project[]).sort(
    (a, b) => b.updatedAt - a.updatedAt
  )
}
export async function readProject(id: string): Promise<Project> {
  const p = await (await database()).get('projects', id)
  if (!p) throw new Error('This project is no longer stored on this device.')
  return parseProject(JSON.stringify(p))
}
/** Raw planar f32 is persisted once; project JSON and clipboard refs contain no PCM. */
export async function storeAudio(audio: AudioData, fileName: string): Promise<SourceRef> {
  const key = `swar-studio-${crypto.randomUUID()}`
  const ref: SourceRef = {
    sampleRate: audio.sampleRate,
    channels: audio.channels.length,
    durationSec: audio.channels[0].length / audio.sampleRate,
    frames: audio.channels[0].length,
    fileName,
  }
  if (supportsOPFS()) {
    let root: FileSystemDirectoryHandle | undefined
    try {
      root = await navigator.storage.getDirectory()
      const dir = await root.getDirectoryHandle(key, { create: true })
      for (let c = 0; c < audio.channels.length; c++) {
        const writable = await (
          await dir.getFileHandle(`${c}.f32`, { create: true })
        ).createWritable()
        try {
          await writable.write(new Float32Array(audio.channels[c]).buffer)
          await writable.close()
        } catch (error) {
          await writable.abort()
          throw error
        }
      }
      return { ...ref, opfsPath: key }
    } catch {
      if (root) await root.removeEntry(key, { recursive: true }).catch(() => {})
      // Private browsing / quota policies can reject OPFS while IndexedDB still works.
    }
  }
  await (
    await database()
  ).put(
    'pcm',
    audio.channels.map((c) => new Blob([new Float32Array(c).buffer])),
    key
  )
  return { ...ref, idbKey: key }
}
export async function loadAudio(ref: SourceRef): Promise<AudioData> {
  try {
    let blobs: Blob[]
    if (ref.opfsPath) {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(ref.opfsPath)
      blobs = await Promise.all(
        Array.from({ length: ref.channels }, async (_, c) =>
          (await dir.getFileHandle(`${c}.f32`)).getFile()
        )
      )
    } else blobs = (await (await database()).get('pcm', ref.idbKey!)) as Blob[]
    if (!blobs || blobs.length !== ref.channels) throw new Error('Missing PCM')
    const channels = await Promise.all(
      blobs.map(async (b) => new Float32Array(await b.arrayBuffer()))
    )
    if (channels.some((c) => c.length !== ref.frames)) throw new Error('Incomplete PCM')
    return { sampleRate: ref.sampleRate, channels }
  } catch {
    throw new Error(
      'The audio referenced by this project is missing. Open it on the original device/browser, or import the original recording again.'
    )
  }
}
