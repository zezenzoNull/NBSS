export interface PeakLevel {
  block: number
  min: Float32Array
  max: Float32Array
}
export type PeakPyramid = PeakLevel[]
/** Level zero is the PCM itself (no extra allocation). Higher levels are exact
 * pairwise extrema, including partial final blocks. */
export function buildPeaks(pcm: Float32Array): PeakPyramid {
  const levels: PeakPyramid = [{ block: 1, min: pcm, max: pcm }]
  while (levels.at(-1)!.block < 65536 && levels.at(-1)!.min.length > 1) {
    const prev = levels.at(-1)!,
      n = Math.ceil(prev.min.length / 2)
    const min = new Float32Array(n),
      max = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      min[i] = Math.min(prev.min[i * 2], prev.min[i * 2 + 1] ?? Infinity)
      max[i] = Math.max(prev.max[i * 2], prev.max[i * 2 + 1] ?? -Infinity)
    }
    levels.push({ block: prev.block * 2, min, max })
  }
  return levels
}
export function peakRange(levels: PeakPyramid, start: number, end: number): [number, number] {
  let min = Infinity,
    max = -Infinity,
    pos = Math.max(0, Math.floor(start))
  end = Math.min(levels[0].min.length, Math.max(pos + 1, Math.ceil(end)))
  // Decompose an arbitrary range into aligned dyadic blocks. No skipped edges.
  while (pos < end) {
    let level = levels.length - 1
    while (level > 0 && (pos % levels[level].block !== 0 || pos + levels[level].block > end))
      level--
    const p = levels[level],
      i = pos / p.block
    min = Math.min(min, p.min[i])
    max = Math.max(max, p.max[i])
    pos += p.block
  }
  return min === Infinity ? [0, 0] : [min, max]
}
export function visiblePeaks(
  levels: PeakPyramid,
  start: number,
  end: number,
  width: number
): Float32Array {
  const out = new Float32Array(width * 2)
  for (let x = 0; x < width; x++)
    out.set(
      peakRange(
        levels,
        start + ((end - start) * x) / width,
        start + ((end - start) * (x + 1)) / width
      ),
      x * 2
    )
  return out
}
