export interface Biquad { b0: number; b1: number; b2: number; a1: number; a2: number }
export function coefficients(b0: number, b1: number, b2: number, a0: number, a1: number, a2: number): Biquad { return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 } }
export function biquad(type: 'lowpass' | 'highpass' | 'notch' | 'peak' | 'lowShelf', rate: number, hz: number, q = Math.SQRT1_2, db = 0): Biquad {
  const w = 2 * Math.PI * Math.min(hz, rate * 0.48) / rate, c = Math.cos(w), a = Math.sin(w) / (2 * q), A = 10 ** (db / 40)
  if (type === 'notch') return coefficients(1, -2 * c, 1, 1 + a, -2 * c, 1 - a)
  if (type === 'lowpass') return coefficients((1 - c) / 2, 1 - c, (1 - c) / 2, 1 + a, -2 * c, 1 - a)
  if (type === 'highpass') return coefficients((1 + c) / 2, -1 - c, (1 + c) / 2, 1 + a, -2 * c, 1 - a)
  if (type === 'peak') return coefficients(1 + a * A, -2 * c, 1 - a * A, 1 + a / A, -2 * c, 1 - a / A)
  const t = 2 * Math.sqrt(A) * a
  return coefficients(A * (A + 1 - (A - 1) * c + t), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - t), A + 1 + (A - 1) * c + t, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - t)
}
export function filterInPlace(x: Float32Array | Float64Array, b: Biquad): void {
  let z1 = 0, z2 = 0
  for (let i = 0; i < x.length; i++) { const v = x[i], y = b.b0 * v + z1; z1 = b.b1 * v - b.a1 * y + z2; z2 = b.b2 * v - b.a2 * y; x[i] = y }
}
