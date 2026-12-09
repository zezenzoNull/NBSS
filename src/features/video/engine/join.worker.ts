import { ALL_FORMATS, AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget,
  CanvasSink, Input, Mp4OutputFormat, Output, StreamTarget, VideoSample, VideoSampleSink, VideoSampleSource,
  canEncodeAudio, canEncodeVideo, type InputAudioTrack, type InputVideoTrack } from 'mediabunny'
import { clipDuration, emptyClip, usableClips, type ClipInfo, type JoinSettings, type SinkDestination } from '../types'
import { validateSettings } from '../presets'
import { outputDimensions } from './dimensions'
import { FramePlanner } from './framePlanner'
import { audioChunkRange, mixStereo, resampleStereo, silence } from './audioConvert'
import type { WorkerRequest, WorkerResponse } from './protocol'

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
  postMessage: (message: WorkerResponse, transfer?: Transferable[]) => void
}
let controller: AbortController | undefined
const pendingDecodes = new Map<number, { resolve: (v: { sampleRate: number; channels: Float32Array[] }) => void; reject: (e: Error) => void }>()
let nextDecodeId = 1
/** Ask the main thread to decode a clip's audio (it has AudioContext; workers don't). */
function decodeAudioViaMain(file: File): Promise<{ sampleRate: number; channels: Float32Array[] }> {
  return new Promise((resolve, reject) => {
    const requestId = nextDecodeId++
    pendingDecodes.set(requestId, { resolve, reject })
    scope.postMessage({ type: 'decodeAudio', requestId, file })
  })
}
/** Apple WebKit (Safari, and every browser on iOS incl. Chrome) — its WebCodecs AudioDecoder
 * fails on some camera clips ("InternalAudioDecoderCocoa decoding failed"), so decode audio another way. */
const webkitOnly = (() => {
  const ua = typeof navigator === 'object' ? navigator.userAgent : ''
  return /iPhone|iPad|iPod/.test(ua) || (/AppleWebKit/.test(ua) && !/(Chrome|Chromium|Edg|OPR|Firefox)\//.test(ua))
})()
scope.onmessage = ({ data }) => {
  if (data.type === 'cancel') { controller?.abort(); return }
  if (data.type === 'decodedAudio') {
    const pending = pendingDecodes.get(data.requestId)
    pendingDecodes.delete(data.requestId)
    if (!pending) return
    if (data.error || !data.channels || !data.sampleRate) pending.reject(new Error(data.error ?? 'Audio decode failed'))
    else pending.resolve({ sampleRate: data.sampleRate, channels: data.channels })
    return
  }
  void (async () => {
    if (data.type === 'probe') {
      const result = await probe(data.file)
      scope.postMessage({ type: 'probe', ...result })
    } else if (data.type === 'support') {
      scope.postMessage({ type: 'support', supported: typeof OffscreenCanvas === 'function' &&
        await canEncodeVideo('avc', { width: data.width, height: data.height, frameRate: data.settings.fps, bitrate: data.settings.videoBitrate }) })
    } else if (data.type === 'join') {
      controller = new AbortController()
      await join(data.clips, data.settings, data.destination, controller.signal)
    }
  })().catch((e: unknown) => scope.postMessage({ type: 'error', message: e instanceof Error ? e.message : String(e),
    aborted: controller?.signal.aborted ?? false }))
}

async function probe(file: File): Promise<{ info: ClipInfo; thumbnail?: Blob }> {
  const info = emptyClip(file)
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw new Error('No readable video track. Try an MP4 or MOV from your camera.')
    const audio = await input.getPrimaryAudioTrack()
    const [duration, width, height, rotation, videoCodec, audioCodec, stats] = await Promise.all([
      input.computeDuration(), track.getDisplayWidth(), track.getDisplayHeight(), track.getRotation(),
      track.getCodec(), audio?.getCodec() ?? null, track.computePacketStats(120),
    ])
    if (!Number.isFinite(duration) || duration <= 0 || !width || !height || !videoCodec) {
      throw new Error('The video is corrupt or uses an unsupported format. Re-save it as MP4 and add it again.')
    }
    Object.assign(info, { durationSec: duration, width, height, rotation, videoCodec, audioCodec,
      hasAudio: !!audio, fps: Number.isFinite(stats.averagePacketRate) ? stats.averagePacketRate : null })
    let thumbnail: Blob | undefined
    try {
      const frame = await new CanvasSink(track, { width: 160, height: 100, fit: 'contain', poolSize: 1 }).getCanvas(duration * 0.1)
      if (frame) thumbnail = await (frame.canvas as OffscreenCanvas).convertToBlob({ type: 'image/jpeg', quality: 0.75 })
    } catch { /* Metadata remains useful on browsers whose decoder requires the FFmpeg fallback. */ }
    return { info, thumbnail }
  } catch (e) {
    info.error = e instanceof Error ? e.message : 'Unable to read this video. Try another file.'
    return { info }
  } finally { input.dispose() }
}

async function join(allClips: ClipInfo[], settings: JoinSettings, destination: SinkDestination, signal: AbortSignal) {
  validateSettings(settings)
  const clips = usableClips(allClips)
  if (!clips.length) throw new Error('Add at least one readable video first.')
  const { width, height } = outputDimensions(clips, settings.maxHeight)
  if (!(await canEncodeVideo('avc', { width, height, frameRate: settings.fps, bitrate: settings.videoBitrate }))) {
    throw new Error(`H.264 encoding at ${width}×${height} is unavailable. Select the FFmpeg fallback or a smaller size.`)
  }
  if (settings.keepAudio) {
    const audioConfig = { sampleRate: 48_000, numberOfChannels: 2, bitrate: settings.audioBitrate }
    if (!(await canEncodeAudio('aac', audioConfig))) {
      const { registerAacEncoder } = await import('@mediabunny/aac-encoder')
      registerAacEncoder()
    }
    if (!(await canEncodeAudio('aac', audioConfig))) throw new Error('AAC encoding is unavailable. Select the FFmpeg fallback.')
  }
  signal.throwIfAborted()
  let writable: FileSystemWritableFileStream | undefined
  let directory: FileSystemDirectoryHandle | undefined
  let output: Output | undefined
  let activeInput: Input | undefined
  let cancelPromise: Promise<void> | undefined
  const cancel = () => { cancelPromise ??= output?.cancel().catch(() => {}); activeInput?.dispose() }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    let target: StreamTarget | BufferTarget
    if (destination.kind === 'buffer') target = new BufferTarget()
    else {
      let handle: FileSystemFileHandle
      if (destination.kind === 'opfs') {
        directory = await navigator.storage.getDirectory()
        handle = await directory.getFileHandle(destination.name, { create: true })
      } else handle = destination.handle
      writable = await handle.createWritable()
      // Wrap explicitly: StreamTarget chunks contain byte positions, not append-only byte arrays.
      const fileStream = writable
      target = new StreamTarget(new WritableStream({
        write: chunk => fileStream.write({ type: 'write', position: chunk.position, data: chunk.data }),
      }), { chunked: true, chunkSize: 4 * 1024 * 1024 })
    }
    output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target })
    const total = clips.reduce((sum, c) => sum + clipDuration(c), 0)
    const started = performance.now()
    let offset = 0
    let index = 0
    let lastProgress = 0
    let encodedVideo = 0, encodedAudio = 0
    let finalizing = false
    const report = (force = false) => {
      const now = performance.now()
      if (!force && now - lastProgress < 120) return
      lastProgress = now
      const mediaTime = Math.min(total, settings.keepAudio ? Math.min(encodedVideo, encodedAudio) : encodedVideo)
      const fraction = mediaTime / total
      scope.postMessage({ type: 'progress', progress: { phase: finalizing ? 'finalizing' : 'encoding', clipIndex: Math.min(index, clips.length - 1), fraction,
        clipFraction: finalizing ? 1 : Math.max(0, Math.min(1, (mediaTime - offset) / clipDuration(clips[Math.min(index, clips.length - 1)]))),
        etaSec: mediaTime > 0 ? (total - mediaTime) * (now - started) / 1000 / mediaTime : undefined } })
    }
    const videoSource = new VideoSampleSource({ codec: 'avc', bitrate: settings.videoBitrate,
      onEncodedPacket: p => { encodedVideo = Math.max(encodedVideo, p.timestamp + p.duration); report() } })
    const audioSource = settings.keepAudio ? new AudioSampleSource({ codec: 'aac', bitrate: settings.audioBitrate,
      onEncodedPacket: p => { encodedAudio = Math.max(encodedAudio, p.timestamp + p.duration); report() } }) : undefined
    // No timestamp snapping here: each trimmed clip ends at its exact media time.
    output.addVideoTrack(videoSource)
    if (audioSource) output.addAudioTrack(audioSource)
    scope.postMessage({ type: 'progress', progress: { phase: 'preparing', clipIndex: 0, fraction: 0 } })
    await output.start()
    for (index = 0; index < clips.length; index++) {
      signal.throwIfAborted()
      const clip = clips[index]
      const duration = clipDuration(clip)
      const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(clip.file) })
      activeInput = input
      try {
        const video = await input.getPrimaryVideoTrack()
        const audio = audioSource ? await input.getPrimaryAudioTrack() : null
        // Audio that WebCodecs can't decode is handled by the main-thread fallback inside encodeAudio.
        if (!video || !(await video.canDecode())) {
          throw new Error(`Cannot decode “${clip.name}” in WebCodecs. Select the FFmpeg fallback or convert this clip to H.264/AAC first.`)
        }
        // Gate both producers to one second apart; concurrent loops alone do not bound muxer queues.
        const gate = new TrackGate(!!audioSource, signal)
        try {
          await Promise.all([
            encodeVideo(video, clip, duration, offset, settings, width, height, videoSource, gate, signal),
            audioSource ? encodeAudio(audio, clip, duration, offset, audioSource, gate, signal) : Promise.resolve(),
          ])
        } catch (e) { gate.fail(e); await output.cancel(); throw e }
      } finally { input.dispose(); activeInput = undefined }
      offset += duration
      report(true)
    }
    signal.throwIfAborted()
    finalizing = true
    scope.postMessage({ type: 'progress', progress: { phase: 'finalizing', clipIndex: clips.length - 1,
      fraction: Math.min(1, (settings.keepAudio ? Math.min(encodedVideo, encodedAudio) : encodedVideo) / total), clipFraction: 1 } })
    await output.finalize()
    signal.throwIfAborted()
    await writable?.close()
    writable = undefined
    if (target instanceof BufferTarget && target.buffer) scope.postMessage({ type: 'done', buffer: target.buffer }, [target.buffer])
    else scope.postMessage({ type: 'done' })
  } catch (e) {
    await output?.cancel().catch(() => {})
    await writable?.abort().catch(() => {})
    if (destination.kind === 'opfs') await directory?.removeEntry(destination.name).catch(() => {})
    throw e
  } finally {
    signal.removeEventListener('abort', cancel)
    await cancelPromise
  }
}

class TrackGate {
  times = [0, 0]
  audio: boolean
  signal: AbortSignal
  error: unknown
  wake: (() => void)[] = []
  constructor(audio: boolean, signal: AbortSignal) { this.audio = audio; this.signal = signal }
  notify() { this.wake.splice(0).forEach(resolve => resolve()) }
  fail(error: unknown) { this.error = error; this.notify() }
  async advance(track: number, time: number) {
    this.times[track] = time; this.notify()
    while (this.audio && time > this.times[1 - track] + 1) {
      this.signal.throwIfAborted()
      if (this.error) throw this.error
      await new Promise<void>(resolve => {
        const abort = () => { resolve(); this.signal.removeEventListener('abort', abort) }
        this.wake.push(() => { this.signal.removeEventListener('abort', abort); resolve() })
        this.signal.addEventListener('abort', abort, { once: true })
      })
    }
    this.signal.throwIfAborted()
    if (this.error) throw this.error
  }
}

async function encodeVideo(track: InputVideoTrack, clip: ClipInfo, duration: number, offset: number,
  settings: JoinSettings, width: number, height: number, source: VideoSampleSource, gate: TrackGate, signal: AbortSignal) {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('Video drawing is unavailable. Select the FFmpeg fallback.')
  const planner = new FramePlanner(duration, settings.fps)
  let haveFrame = false
  const emit = async (i: number) => {
    signal.throwIfAborted()
    const sample = new VideoSample(canvas, { timestamp: offset + planner.time(i), duration: planner.frameDuration(i) })
    try { await source.add(sample) } finally { sample.close() }
    await gate.advance(0, Math.min(duration, planner.time(i) + planner.frameDuration(i)))
  }
  try {
    for await (const frame of new VideoSampleSink(track).samples(clip.trimStartSec, clip.trimStartSec + duration)) {
      try {
        signal.throwIfAborted()
        // Keep the previous canvas for gap filling; replace it only after all earlier ticks are emitted.
        if (haveFrame) for (const i of planner.before(Math.max(0, frame.timestamp - clip.trimStartSec))) await emit(i)
        context.fillStyle = 'black'; context.fillRect(0, 0, width, height)
        frame.drawWithFit(context, { fit: settings.fit }) // Mediabunny applies rotation and pixel aspect ratio.
        haveFrame = true
      } finally { frame.close() }
    }
    if (!haveFrame) throw new Error(`No frames could be decoded from “${clip.name}”. Try a different trim or FFmpeg.`)
    for (const i of planner.finish()) await emit(i)
    await gate.advance(0, duration)
  } catch (e) { gate.fail(e); throw e }
}

async function encodeAudio(track: InputAudioTrack | null, clip: ClipInfo, duration: number, offset: number,
  source: AudioSampleSource, gate: TrackGate, signal: AbortSignal) {
  // Absolute rounded boundaries avoid per-clip sample rounding drift over dozens of clips.
  const origin = Math.round(offset * 48_000)
  const totalFrames = Math.round((offset + duration) * 48_000) - origin
  let written = 0
  const emit = async (pcm: Float32Array<ArrayBuffer>, count: number) => {
    signal.throwIfAborted()
    const sample = new AudioSample({ data: pcm, format: 'f32-planar', numberOfChannels: 2,
      sampleRate: 48_000, timestamp: (origin + written) / 48_000 })
    try { await source.add(sample) } finally { sample.close() }
    written += count
    await gate.advance(1, Math.min(duration, written / 48_000))
  }
  const padTo = async (end: number) => {
    while (written < end) { const count = Math.min(4096, end - written); await emit(silence(count), count) }
  }
  /** Fill [written, totalFrames) from a main-thread decode of the whole clip; silence if that fails too. */
  const fallback = async () => {
    let decoded: { sampleRate: number; channels: Float32Array[] }
    try { decoded = await decodeAudioViaMain(clip.file) } catch {
      scope.postMessage({ type: 'notice', message: `The sound of “${clip.name}” could not be decoded on this device, so that clip is silent in the merged video.` })
      await padTo(totalFrames)
      return
    }
    signal.throwIfAborted()
    const [left, right] = mixStereo(decoded.channels)
    while (written < totalFrames) {
      const count = Math.min(4096, totalFrames - written)
      const position = (clip.trimStartSec + written / 48_000) * decoded.sampleRate
      if (position >= left.length) await emit(silence(count), count)
      else await emit(resampleStereo([left, right], decoded.sampleRate, 48_000, count, position), count)
    }
  }
  const useWebCodecs = !!track && !webkitOnly && await track.canDecode().catch(() => false)
  try {
    if (track && !useWebCodecs) await fallback()
    else if (track) try { for await (const sample of new AudioSampleSink(track).samples(clip.trimStartSec, clip.trimStartSec + duration)) {
      try {
        signal.throwIfAborted()
        const range = audioChunkRange(sample.timestamp, sample.duration, clip.trimStartSec, totalFrames)
        await padTo(range.start)
        const start = Math.max(written, range.start)
        if (range.end <= start) continue
        const channels = Array.from({ length: sample.numberOfChannels }, (_, planeIndex) => {
          const data = new Float32Array(sample.numberOfFrames)
          sample.copyTo(data, { planeIndex, format: 'f32-planar' }); return data
        })
        const position = (clip.trimStartSec + start / 48_000 - sample.timestamp) * sample.sampleRate
        const count = range.end - start
        await emit(resampleStereo(channels, sample.sampleRate, 48_000, count, position), count)
      } finally { sample.close() }
    } } catch (e) {
      // WebCodecs AudioDecoder failed mid-clip: continue from where it stopped with the main-thread decoder.
      if (signal.aborted) throw e
      console.warn('[video] AudioDecoder failed, using fallback decode for', clip.name, e)
      await fallback()
    }
    await padTo(totalFrames)
    await gate.advance(1, duration)
  } catch (e) { gate.fail(e); throw e }
}
