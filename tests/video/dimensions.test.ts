import { describe, expect, it } from 'vitest'
import { outputDimensions } from '../../src/features/video/engine/dimensions'
import { clip } from './helpers'
describe('output dimensions', () => {
  it('chooses landscape majority and even 16:9 dimensions', () => {
    expect(outputDimensions([clip(), clip(), clip({ width: 720, height: 1280 })], 480)).toMatchObject({ width: 854, height: 480, portrait: false })
  })
  it('chooses portrait majority using display dimensions after rotation', () => {
    const rotated = clip({ width: 720, height: 1280, rotation: 90 })
    expect(outputDimensions([rotated, rotated, clip()], 720)).toMatchObject({ width: 720, height: 1280, portrait: true })
  })
  it('does not rotate display dimensions twice', () => {
    expect(outputDimensions([clip({ width: 1920, height: 1080, rotation: 270 })], 1080).portrait).toBe(false)
  })
  it('caps to the largest short side, rounds down odd sizes, uses landscape on a tie', () => {
    expect(outputDimensions([clip({ width: 641, height: 481 }), clip({ width: 240, height: 320 })], 1080))
      .toMatchObject({ width: 854, height: 480, capped: true, portrait: false })
  })
})
