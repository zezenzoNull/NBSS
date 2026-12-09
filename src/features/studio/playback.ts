import type { AudioData } from '../audio/dsp/types'
import { unlockAudio } from '../../lib/audioUnlock'

/** A single Web Audio clock drives transport, scopes, meters and the playhead. */
export class StudioPlayback {
  private context?: AudioContext
  private source?: AudioBufferSourceNode
  private buffer?: AudioBuffer
  private preview?: { wet: AudioBuffer; dry: AudioBuffer }
  private base = 0
  private started = 0
  private end = 0
  private loopStart = 0
  private loopEnd = 0
  private loop = false
  private playing = false
  private paused = false
  private playStart = 0
  private generation = 0
  analyser?: AnalyserNode
  channels: AnalyserNode[] = []
  private audio?: AudioData
  private previewAudio?: { wet: AudioData; dry: AudioData }
  private monitor?: AudioData
  private meterAudio?: AudioData
  private getContext(): AudioContext {
    if (!this.context) {
      this.context = new AudioContext()
      this.analyser = this.context.createAnalyser()
      this.analyser.fftSize = 2048
      const splitter = this.context.createChannelSplitter(2)
      this.analyser.connect(splitter)
      this.analyser.connect(this.context.destination)
      this.channels = [0, 1].map((c) => {
        const node = this.context!.createAnalyser()
        node.fftSize = 1024
        splitter.connect(node, c)
        return node
      })
    }
    return this.context
  }
  private makeBuffer(a: AudioData): AudioBuffer {
    const context = this.getContext(),
      b = context.createBuffer(a.channels.length, Math.max(1, a.channels[0].length), a.sampleRate)
    a.channels.forEach((c, i) => b.copyToChannel(new Float32Array(c), i))
    return b
  }
  setAudio(a: AudioData, monitor?: AudioData) {
    const pos = this.position
    this.stop()
    this.audio = a
    this.monitor = monitor
    this.buffer = undefined
    this.preview = undefined
    this.previewAudio = undefined
    this.meterAudio = undefined
    this.base = Math.min(pos, a.channels[0].length / a.sampleRate)
  }
  /** Multichannel meters read original PCM on the same clock, before downmix. */
  meterValues(channel: number, values: Float32Array<ArrayBuffer>) {
    values.fill(0)
    if (this.channelCount <= 2) { this.channels[channel]?.getFloatTimeDomainData(values); return }
    if (!this.playing) return
    const a = this.meterAudio ?? this.audio
    if (!a?.channels[channel]) return
    const start = Math.floor(this.position * a.sampleRate)
    values.set(a.channels[channel].subarray(start, start + values.length))
  }
  get isPlaying() {
    return this.playing
  }
  get isPaused() { return this.paused }
  get channelCount() { return this.audio?.channels.length ?? 1 }
  get range() { return { start: this.loopStart, end: this.end } }
  get position(): number {
    if (!this.playing || !this.context) return this.base
    const elapsed = this.context.currentTime - this.started
    if (this.loop && this.loopEnd > this.loopStart) {
      const p = this.base + elapsed
      return p < this.loopEnd
        ? p
        : this.loopStart + ((p - this.loopEnd) % (this.loopEnd - this.loopStart))
    }
    return Math.min(this.end, this.base + elapsed)
  }
  async play(start: number, end: number, loop: boolean, loopStart = start) {
    if (!this.audio && !this.preview) return
    const context = this.getContext()
    unlockAudio(context) // must run inside the tap, before any await (iPhone silent switch / gesture rule)
    if (!this.buffer && this.audio) {
      if (this.audio.channels.length > 2 && !this.monitor) throw new Error('Monitoring mix is unavailable. Reopen this document.')
      this.buffer = this.makeBuffer(this.monitor ?? this.audio)
    }
    if (!this.buffer || end <= start) return
    this.pause()
    const generation = ++this.generation
    await context.resume()
    if (generation !== this.generation) return
    const source = context.createBufferSource()
    source.buffer = this.buffer
    source.loop = loop
    source.loopStart = loopStart
    source.loopEnd = end
    source.connect(this.analyser!)
    this.source = source
    this.base = start
    this.started = context.currentTime
    this.end = end
    this.loopStart = loopStart
    this.loopEnd = end
    this.loop = loop
    this.playing = true
    this.paused = false
    this.playStart = loopStart
    source.onended = () => {
      if (generation === this.generation && !loop) {
        this.base = end
        this.playing = false
        this.paused = false
        source.disconnect()
      }
    }
    if (loop) source.start(0, start)
    else source.start(0, start, end - start)
  }
  pause() {
    this.paused = this.playing || this.paused
    const pos = this.position
    this.generation++
    this.source?.stop()
    this.source?.disconnect()
    this.source = undefined
    this.playing = false
    this.base = pos
  }
  stop() {
    this.pause()
    this.base = this.playStart
    this.paused = false
  }
  seek(seconds: number) {
    const playing = this.playing,
      end = this.end,
      loop = this.loop,
      loopStart = this.loopStart
    this.pause()
    this.base = seconds
    const duration = this.buffer?.duration ?? (this.audio ? this.audio.channels[0].length / this.audio.sampleRate : end)
    const outside = seconds < loopStart || seconds >= end
    if (playing) void this.play(seconds, outside ? duration : end, loop, outside ? seconds : loopStart)
  }
  setLooping(enabled: boolean) {
    if (this.playing) void this.play(this.position, this.end, enabled, this.loopStart)
  }
  setLoopRegion(start: number, end: number, enabled: boolean) {
    if (!this.playing || end <= start) return
    const position = this.position
    void this.play(position >= start && position < end ? position : start, end, enabled, start)
  }
  async startPreview(wet: AudioData, dry: AudioData, bypass: boolean, wetMonitor?: AudioData, dryMonitor?: AudioData) {
    this.pause()
    this.preview = { wet: this.makeBuffer(wetMonitor ?? wet), dry: this.makeBuffer(dryMonitor ?? dry) }
    this.previewAudio = { wet, dry }
    this.meterAudio = bypass ? dry : wet
    this.buffer = bypass ? this.preview.dry : this.preview.wet
    await this.play(0, this.buffer.duration, false)
  }
  bypass(value: boolean) {
    if (!this.preview) return
    const pos = this.position,
      active = this.playing
    this.pause()
    this.meterAudio = value ? this.previewAudio?.dry : this.previewAudio?.wet
    this.buffer = value ? this.preview.dry : this.preview.wet
    this.base = Math.min(pos, this.buffer.duration)
    if (active) void this.play(this.base, this.buffer.duration, false)
  }
  endPreview() {
    this.pause()
    this.preview = undefined
    this.previewAudio = undefined
    this.meterAudio = undefined
    this.buffer = undefined
    this.base = 0
    this.paused = false
  }
  dispose() {
    this.stop()
    void this.context?.close()
    this.context = undefined
  }
}
