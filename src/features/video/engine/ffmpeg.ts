import { FFFSType } from '@ffmpeg/ffmpeg'
import { getFFmpeg, resetFFmpeg, subscribeFFmpegLog } from '../../../lib/ffmpeg'
import { validateSettings } from '../presets'
import { clipDuration, usableClips, type VideoEngine } from '../types'
import { probeVideo } from './webcodecs'
import { PRESETS } from '../presets'
import { buildConcatList, buildCopyArgs, buildFFmpegArgs, canStreamCopy, parseFFmpegTime } from './filterGraph'

export const ffmpegEngine: VideoEngine = {
  id: 'ffmpeg',
  isSupported: async () => typeof Worker === 'function' && typeof WebAssembly === 'object',
  probe: probeVideo,
  async join(allClips, settings, sink, opts) {
    validateSettings(settings)
    const clips = usableClips(allClips)
    if (!clips.length) throw new Error('Add at least one readable video first.')
    const copy = settings.preset === 'original' && canStreamCopy(clips, settings.keepAudio)
    if (settings.preset === 'original' && !copy) {
      opts.onNotice?.('These clips were recorded with different settings, so they are being re-compressed at Balanced quality (slower).')
      settings = { ...PRESETS.balanced, keepAudio: settings.keepAudio, fit: settings.fit }
    }
    opts.signal.throwIfAborted()
    const abort = () => { void resetFFmpeg() }
    opts.signal.addEventListener('abort', abort, { once: true })
    const total = clips.reduce((sum, clip) => sum + clipDuration(clip), 0)
    const started = performance.now()
    const mount = `/swar-in-${crypto.randomUUID()}`
    const path = `/swar-${crypto.randomUUID()}.mp4`
    let unsubscribe: (() => void) | undefined
    let mounted = false
    let ff: Awaited<ReturnType<typeof getFFmpeg>> | undefined
    let lastLines: string[] = []
    try {
      opts.onProgress({ phase: 'preparing', clipIndex: 0, fraction: 0 })
      ff = await getFFmpeg()
      opts.signal.throwIfAborted()
      unsubscribe = subscribeFFmpegLog(ff, line => {
        lastLines = [...lastLines.slice(-5), line]
        const time = parseFFmpegTime(line)
        if (time === null) return
        const encoded = Math.max(0, Math.min(total, time))
        let clipIndex = 0, offset = 0
        while (clipIndex < clips.length - 1 && offset + clipDuration(clips[clipIndex]) <= encoded) offset += clipDuration(clips[clipIndex++])
        opts.onProgress({ phase: 'encoding', clipIndex, fraction: encoded / total,
          clipFraction: Math.min(1, (encoded - offset) / clipDuration(clips[clipIndex])),
          etaSec: encoded > 0 ? (total - encoded) * (performance.now() - started) / 1000 / encoded : undefined })
      })
      await ff.createDir(mount)
      // Blob-backed File aliases avoid filename collisions without reading input bytes into RAM.
      await ff.mount(FFFSType.WORKERFS, { files: clips.map((c, i) => new File([c.file], `clip-${i}`)) }, mount)
      mounted = true
      const list = `/swar-list-${crypto.randomUUID()}.txt`
      if (copy) await ff.writeFile(list, new TextEncoder().encode(buildConcatList(clips, mount)))
      let code = await ff.exec(copy ? buildCopyArgs(list, settings, path) : buildFFmpegArgs(clips, settings, mount, path))
      if (copy) {
        await ff.deleteFile(list).catch(() => {})
        if (code !== 0 && !opts.signal.aborted) {
          // Streams that looked compatible but are not: fall back to a normal Balanced re-encode.
          opts.onNotice?.('These clips could not be joined without re-compressing, so they are being re-compressed at Balanced quality.')
          code = await ff.exec(buildFFmpegArgs(clips, { ...PRESETS.balanced, keepAudio: settings.keepAudio, fit: settings.fit }, mount, path))
        }
      }
      opts.signal.throwIfAborted()
      if (code !== 0) throw new Error(`FFmpeg could not finish (exit ${code}). Try Small quality, fewer clips, or WebCodecs. ${lastLines.slice(-2).join(' ')}`)
      opts.onProgress({ phase: 'finalizing', clipIndex: clips.length - 1, fraction: 1, clipFraction: 1 })
      const data = await ff.readFile(path)
      if (typeof data === 'string') throw new Error('FFmpeg returned an unreadable output.')
      const blob = new Blob([data as Uint8Array<ArrayBuffer>], { type: 'video/mp4' })
      opts.signal.throwIfAborted()
      if (sink.destination.kind === 'buffer') await sink.complete({ blob })
      else {
        const handle = sink.destination.kind === 'file' ? sink.destination.handle
          : await (await navigator.storage.getDirectory()).getFileHandle(sink.destination.name, { create: true })
        const writable = await handle.createWritable()
        try { await writable.write(blob); opts.signal.throwIfAborted(); await writable.close() }
        catch (e) { await writable.abort().catch(() => {}); throw e }
        await sink.complete(sink.destination.kind === 'file' ? { handle } : { blob: await handle.getFile(), tempName: sink.destination.name })
      }
    } catch (e) {
      if (sink.destination.kind === 'opfs') {
        const name = sink.destination.name
        await navigator.storage.getDirectory().then(root => root.removeEntry(name)).catch(() => {})
      }
      if (opts.signal.aborted) throw new DOMException('Export cancelled', 'AbortError')
      throw e
    } finally {
      opts.signal.removeEventListener('abort', abort)
      unsubscribe?.()
      if (ff && !opts.signal.aborted) {
        await ff.deleteFile(path).catch(() => {})
        if (mounted) await ff.unmount(mount).catch(() => {})
        await ff.deleteDir(mount).catch(() => {})
      }
    }
  },
}
