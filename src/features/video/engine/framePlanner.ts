/** Streaming CFR planner: retain the latest source at/before each output tick.
 * push() emits ticks before a new source arrives; finish() holds the last frame to the boundary.
 * The same planner drives production encoding and the pure frame-count tests. */
export class FramePlanner {
  readonly count: number
  readonly duration: number
  readonly fps: number
  next = 0
  constructor(duration: number, fps: number) {
    this.duration = duration; this.fps = fps
    this.count = Math.max(1, Math.round(duration * fps))
  }
  time(index: number) { return index / this.fps }
  frameDuration(index: number) { return index === this.count - 1 ? Math.max(0, this.duration - this.time(index)) : 1 / this.fps }
  *before(sourceTime: number): Generator<number> {
    while (this.next < this.count && this.time(this.next) < sourceTime - 1e-7) yield this.next++
  }
  *finish(): Generator<number> { while (this.next < this.count) yield this.next++ }
}
export function planFrames(sourceTimestamps: number[], duration: number, fps: number) {
  const planner = new FramePlanner(duration, fps)
  const result: { timestamp: number; sourceIndex: number }[] = []
  let last = 0
  sourceTimestamps.forEach((time, sourceIndex) => {
    for (const i of planner.before(time)) result.push({ timestamp: planner.time(i), sourceIndex: last })
    last = sourceIndex
  })
  for (const i of planner.finish()) result.push({ timestamp: planner.time(i), sourceIndex: last })
  return result
}
