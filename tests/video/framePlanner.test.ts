import { describe, expect, it } from 'vitest'
import { planFrames, FramePlanner } from '../../src/features/video/engine/framePlanner'
describe('constant frame-rate planner', () => {
  it('drops surplus 60fps source frames for 24fps output', () => {
    const frames = planFrames(Array.from({ length: 120 }, (_, i) => i / 60), 2, 24)
    expect(frames).toHaveLength(48)
    expect(new Set(frames.map(f => f.sourceIndex)).size).toBe(48)
    expect(frames[1].sourceIndex).toBe(2)
  })
  it('duplicates the last frame through gaps and to the exact trim boundary', () => {
    const frames = planFrames([0, 0.1, 0.8], 1, 10)
    expect(frames.map(f => f.sourceIndex)).toEqual([0, 1, 1, 1, 1, 1, 1, 1, 2, 2])
  })
  it.each([24, 25, 30, 60])('emits round(duration*fps) strictly increasing timestamps at %i fps', fps => {
    const duration = 3.123
    const frames = planFrames([0, 0.01, 0.9, 1.7, 2.8], duration, fps)
    expect(frames).toHaveLength(Math.round(duration * fps))
    expect(frames.every((frame, i) => !i || frame.timestamp > frames[i - 1].timestamp)).toBe(true)
    const planner = new FramePlanner(duration, fps)
    expect(planner.time(planner.count - 1) + planner.frameDuration(planner.count - 1)).toBeCloseTo(duration, 9)
  })
})
