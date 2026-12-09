import { clipDuration, type ClipInfo, type JoinSettings } from '../types'
import { outputDimensions } from './dimensions'

const seconds = (value: number) => value.toFixed(6)
export function buildFilterGraph(clips: ClipInfo[], settings: JoinSettings) {
  const { width, height } = outputDimensions(clips, settings.maxHeight)
  const filters: string[] = []
  clips.forEach((clip, i) => {
    const duration = seconds(clipDuration(clip))
    const start = seconds(clip.trimStartSec), end = seconds(clip.trimEndSec ?? clip.durationSec)
    const fit = settings.fit === 'contain'
      ? `scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=bilinear,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black`
      : `scale=${width}:${height}:force_original_aspect_ratio=increase:force_divisible_by=2:flags=bilinear,crop=${width}:${height}`
    filters.push(`[${i}:v:0]trim=start=${start}:end=${end},setpts=PTS-STARTPTS,${fit},setsar=1,fps=${settings.fps},format=yuv420p,tpad=stop_mode=clone:stop_duration=${duration},trim=duration=${duration}[v${i}]`)
    if (settings.keepAudio) filters.push(clip.hasAudio
      ? `[${i}:a:0]atrim=start=${start}:end=${end},asetpts=PTS-STARTPTS,aresample=48000:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=duration=${duration}[a${i}]`
      : `anullsrc=r=48000:cl=stereo,atrim=duration=${duration},asetpts=PTS-STARTPTS[a${i}]`)
  })
  filters.push(clips.map((_, i) => `[v${i}]${settings.keepAudio ? `[a${i}]` : ''}`).join('') +
    `concat=n=${clips.length}:v=1:a=${settings.keepAudio ? 1 : 0}[vout]${settings.keepAudio ? '[aout]' : ''}`)
  return filters.join(';')
}
export function buildFFmpegArgs(clips: ClipInfo[], settings: JoinSettings, inputDirectory = '/in', outputPath = '/swar-output.mp4') {
  const args = ['-y', '-hide_banner']
  clips.forEach((_, i) => args.push('-i', `${inputDirectory}/clip-${i}`))
  args.push('-filter_complex', buildFilterGraph(clips, settings), '-map', '[vout]')
  if (settings.keepAudio) args.push('-map', '[aout]', '-c:a', 'aac', '-b:a', String(settings.audioBitrate), '-ar', '48000', '-ac', '2')
  else args.push('-an')
  // superfast/ultrafast: single-threaded wasm x264 is the bottleneck on weak devices; bitrate still caps the size.
  return [...args, '-c:v', 'libx264', '-preset', settings.maxHeight <= 480 ? 'ultrafast' : 'superfast', '-b:v', String(settings.videoBitrate), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outputPath]
}
export function parseFFmpegTime(line: string): number | null {
  const m = /time=\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line)
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null
}

/** Original mode in FFmpeg: same codec, size, rotation and audio layout lets the concat demuxer copy the video. */
export function canStreamCopy(clips: ClipInfo[], keepAudio: boolean) {
  const [a] = clips
  return !!a && clips.every(c => c.videoCodec === a.videoCodec && c.width === a.width && c.height === a.height &&
    c.rotation === a.rotation && Math.abs((c.fps ?? 0) - (a.fps ?? 0)) < 0.5 &&
    (!keepAudio || (c.hasAudio && c.audioCodec === a.audioCodec)))
}
export function buildConcatList(clips: ClipInfo[], inputDirectory: string) {
  return ['ffconcat version 1.0', ...clips.flatMap((c, i) => [
    `file '${inputDirectory}/clip-${i}'`,
    ...(c.trimStartSec > 0 ? [`inpoint ${seconds(c.trimStartSec)}`] : []),
    ...(c.trimEndSec !== null ? [`outpoint ${seconds(c.trimEndSec)}`] : []),
  ])].join('\n') + '\n'
}
export function buildCopyArgs(listPath: string, settings: JoinSettings, outputPath: string) {
  const args = ['-y', '-hide_banner', '-f', 'concat', '-safe', '0', '-i', listPath, '-map', '0:v:0', '-c:v', 'copy']
  if (settings.keepAudio) args.push('-map', '0:a:0', '-c:a', 'aac', '-b:a', String(settings.audioBitrate), '-ar', '48000', '-ac', '2')
  else args.push('-an')
  return [...args, '-movflags', '+faststart', outputPath]
}
