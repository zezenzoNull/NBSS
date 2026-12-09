import type { ClipInfo } from '../types'

/** ClipInfo already stores rotated display dimensions; never swap them a second time. Ties use landscape. */
export function outputDimensions(clips: Pick<ClipInfo, 'width' | 'height' | 'rotation'>[], maxHeight: number) {
  const sources = clips.filter(c => c.width > 0 && c.height > 0)
  const portrait = sources.filter(c => c.height > c.width).length > sources.length / 2
  const largest = Math.max(2, ...sources.map(c => Math.min(c.width, c.height)))
  const shortSide = Math.max(2, Math.floor(Math.min(maxHeight, largest) / 2) * 2)
  const longSide = Math.max(2, Math.round(shortSide * 16 / 9 / 2) * 2)
  return { width: portrait ? shortSide : longSide, height: portrait ? longSide : shortSide,
    shortSide, capped: shortSide < maxHeight, portrait }
}
