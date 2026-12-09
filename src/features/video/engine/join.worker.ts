import { ALL_FORMATS, AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget,
  CanvasSink, EncodedPacketSink, EncodedVideoPacketSource, Input, Mp4OutputFormat, Output, StreamTarget, VideoSample,
  VideoSampleSink, VideoSampleSource, canEncodeAudio, canEncodeVideo, type EncodedPacket, type InputAudioTrack,
  type InputVideoTrack, type Rotation, type VideoCodec } from 'mediabunny'
import { clipDuration, emptyClip, usableClips, type ClipInfo, type JoinSettings, type SinkDestination } from '../types'
import { PRESETS, validateSettings } from '../presets'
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
  let copy: CopyFormat | null = null
  if (settings.preset === 'original') {
    copy = await copyFormat(clips).catch(() => null)
    if (!copy) {
      notice('These clips were recorded with different settings, so they are being re-compressed at Balanced quality (slower).')
      settings = { ...PRESETS.balanced, keepAudio: settings.keepAudio, fit: settings.fit }
    } else if (clips.some(c => c.trimStartSec > 0 || c.trimEndSec !== null)) {
      notice('Original mode cuts at the camera’s key frames, so trimmed edges may move by up to about 2 seconds.')
    }
  }
  const { width, height } = outputDimensions(clips, settings.maxHeight)
  if (!copy && !(await canEncodeVideo('avc', { width, height, frameRate: settings.fps, bitrate: settings.videoBitrate }))) {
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
    const videoSource = copy ? new EncodedVideoPacketSource(copy.codec) : new VideoSampleSource({ codec: 'avc', bitrate: settings.videoBitrate,
      onEncodedPacket: p => { encodedVideo = Math.max(encodedVideo, p.timestamp + p.duration); report() } })
    const audioSource = settings.keepAudio ? new AudioSampleSource({ codec: 'aac', bitrate: settings.audioBitrate,
      onEncodedPacket: p => { encodedAudio = Math.max(encodedAudio, p.timestamp + p.duration); report() } }) : undefined
    // No timestamp snapping here: each trimmed clip ends at its exact media time.
    output.addVideoTrack(videoSource, copy ? { rotation: copy.rotation } : undefined)
    let firstPacket = true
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
        let segment = { clip, duration }
        try {
          if (copy && videoSource instanceof EncodedVideoPacketSource) {
            // Copy the camera's compressed packets between key frames; only the sound is re-encoded.
            const sink = new EncodedPacketSink(video)
            const range = await keyRange(sink, video, clip)
            segment = { clip: { ...clip, trimStartSec: range.start, trimEndSec: range.end }, duration: range.end - range.start }
            const base = offset, format = copy
            await Promise.all([
              (async () => {
                try {
                  for await (const packet of sink.packets(range.first, range.stop ?? undefined)) {
                    signal.throwIfAborted()
                    const time = Math.max(0, packet.timestamp - range.start)
                    await videoSource.add(packet.clone({ timestamp: base + time }), firstPacket ? { decoderConfig: format.config } : undefined)
                    firstPacket = false
                    encodedVideo = Math.max(encodedVideo, base + time + packet.duration); report()
                    await gate.advance(0, Math.min(segment.duration, time + packet.duration))
                  }
                  await gate.advance(0, segment.duration)
                } catch (e) { gate.fail(e); throw e }
              })(),
              audioSource ? encodeAudio(audio, segment.clip, segment.duration, offset, audioSource, gate, signal) : Promise.resolve(),
            ])
          } else {
            await Promise.all([
              encodeVideo(video, clip, duration, offset, settings, width, height, videoSource as VideoSampleSource, gate, signal),
              audioSource ? encodeAudio(audio, clip, duration, offset, audioSource, gate, signal) : Promise.resolve(),
            ])
          }
        } catch (e) { gate.fail(e); await output.cancel(); throw e }
        offset += segment.duration
      } finally { input.dispose(); activeInput = undefined }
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

const notice = (message: string) => scope.postMessage({ type: 'notice', message })

interface CopyFormat { codec: VideoCodec; config: VideoDecoderConfig; rotation: Rotation }
const bytes = (b?: AllowSharedBufferSource) => !b ? new Uint8Array() : b instanceof ArrayBuffer || (typeof SharedArrayBuffer === 'function' && b instanceof SharedArrayBuffer)
  ? new Uint8Array(b) : new Uint8Array((b as ArrayBufferView).buffer, (b as ArrayBufferView).byteOffset, (b as ArrayBufferView).byteLength)
const sameBytes = (a?: AllowSharedBufferSource, b?: AllowSharedBufferSource) => {
  const x = bytes(a), y = bytes(b)
  return x.length === y.length && x.every((v, i) => v === y[i])
}
/** Clips can be copied without re-encoding only if every decoder sees the same stream format. */
async function copyFormat(clips: ClipInfo[]): Promise<CopyFormat | null> {
  let ref: (CopyFormat & { width: number; height: number }) | null = null
  for (const clip of clips) {
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(clip.file) })
    try {
      const track = await input.getPrimaryVideoTrack()
      if (!track) return null
      const [codec, config, width, height, rotation] = await Promise.all([track.getCodec(), track.getDecoderConfig(),
        track.getCodedWidth(), track.getCodedHeight(), track.getRotation()])
      if (!codec || !config || (codec !== 'avc' && codec !== 'hevc')) return null
      if (!ref) ref = { codec, config, rotation, width, height }
      else if (ref.codec !== codec || ref.width !== width || ref.height !== height || ref.rotation !== rotation ||
        ref.config.codec !== config.codec || !sameBytes(ref.config.description, config.description)) return null
    } finally { input.dispose() }
  }
  return ref && { codec: ref.codec, config: ref.config, rotation: ref.rotation }
}
/** Widen a trim to whole groups of pictures: start at the key frame at/before the trim, stop at the key frame at/after its end. */
async function keyRange(sink: EncodedPacketSink, track: InputVideoTrack, clip: ClipInfo) {
  const first = (await sink.getKeyPacket(clip.trimStartSec, { verifyKeyPackets: true })) ?? (await sink.getFirstPacket())
  if (!first) throw new Error(`No video could be read from “${clip.name}”.`)
  let stop: EncodedPacket | null = null
  if (clip.trimEndSec !== null) {
    const key = await sink.getKeyPacket(clip.trimEndSec, { verifyKeyPackets: true })
    stop = key && key.timestamp >= clip.trimEndSec - 1e-6 ? key : key ? await sink.getNextKeyPacket(key, { verifyKeyPackets: true }) : null
    if (stop && stop.timestamp <= first.timestamp) stop = null
  }
  const end = stop ? stop.timestamp : await track.computeDuration()
  return { first, stop, start: first.timestamp, end: Math.max(end, first.timestamp + 1e-3) }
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
  // Hold the latest decoded frame and draw it only if an output tick needs it, so 60 fps sources
  // exported at 30 fps skip half the scaling work (a large saving on weak phones).
  let held: VideoSample | null = null
  const draw = (frame: VideoSample) => {
    context.fillStyle = 'black'; context.fillRect(0, 0, width, height)
    frame.drawWithFit(context, { fit: settings.fit }) // Mediabunny applies rotation and pixel aspect ratio.
  }
  const emit = async (i: number) => {
    signal.throwIfAborted()
    const sample = new VideoSample(canvas, { timestamp: offset + planner.time(i), duration: planner.frameDuration(i) })
    try { await source.add(sample) } finally { sample.close() }
    await gate.advance(0, Math.min(duration, planner.time(i) + planner.frameDuration(i)))
  }
  try {
    for await (const frame of new VideoSampleSink(track).samples(clip.trimStartSec, clip.trimStartSec + duration)) {
      const previous = held
      held = frame
      haveFrame = true
      if (previous) try {
        signal.throwIfAborted()
        // Ticks before this frame show the previous frame; draw it once, and not at all if no tick needs it.
        let drawn = false
        for (const i of planner.before(Math.max(0, frame.timestamp - clip.trimStartSec))) {
          if (!drawn) { draw(previous); drawn = true }
          await emit(i)
        }
      } finally { previous.close() }
    }
    if (!haveFrame || !held) throw new Error(`No frames could be decoded from “${clip.name}”. Try a different trim or FFmpeg.`)
    let drawn = false
    for (const i of planner.finish()) { if (!drawn) { draw(held); drawn = true }; await emit(i) }
    await gate.advance(0, duration)
  } catch (e) { gate.fail(e); throw e } finally { held?.close() }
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
