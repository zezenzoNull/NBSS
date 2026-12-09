/**
 * iPhone/iPad fix: iOS plays Web Audio through the "ambient" channel, which the ringer (silent) switch mutes,
 * and it only starts audio from a user gesture. Call this synchronously inside the tap/click handler,
 * before any `await`, every time playback starts.
 */
type SessionNavigator = Navigator & { audioSession?: { type: string } }

let silentElement: HTMLAudioElement | undefined

const isAppleMobile = () => typeof navigator === 'object' &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

/** A 0.25 s silent 8 kHz mono WAV, built in memory (no network request). */
function silentWavUrl(): string {
  const frames = 2000, bytes = new DataView(new ArrayBuffer(44 + frames * 2))
  const text = (offset: number, s: string) => [...s].forEach((c, i) => bytes.setUint8(offset + i, c.charCodeAt(0)))
  text(0, 'RIFF'); bytes.setUint32(4, 36 + frames * 2, true); text(8, 'WAVE'); text(12, 'fmt ')
  bytes.setUint32(16, 16, true); bytes.setUint16(20, 1, true); bytes.setUint16(22, 1, true)
  bytes.setUint32(24, 8000, true); bytes.setUint32(28, 16000, true); bytes.setUint16(32, 2, true); bytes.setUint16(34, 16, true)
  text(36, 'data'); bytes.setUint32(40, frames * 2, true)
  return URL.createObjectURL(new Blob([bytes.buffer], { type: 'audio/wav' }))
}

export function unlockAudio(context?: AudioContext): void {
  const nav = navigator as SessionNavigator
  // Safari 16.4+ / iOS 17+: "playback" ignores the silent switch, like a music app.
  try { if (nav.audioSession && nav.audioSession.type !== 'playback') nav.audioSession.type = 'playback' } catch { /* not settable */ }
  if (context && context.state !== 'running') void context.resume().catch(() => {})
  // Older iOS: playing any <audio> element moves the page into the playback session.
  if (isAppleMobile() && !nav.audioSession) {
    if (!silentElement) {
      silentElement = new Audio(silentWavUrl())
      silentElement.loop = true
      silentElement.setAttribute('playsinline', '')
    }
    void silentElement.play().catch(() => {})
  }
}
