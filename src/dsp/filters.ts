export function mean(x: ArrayLike<number>): number {
  let s = 0
  for (let i = 0; i < x.length; i++) s += x[i]
  return x.length ? s / x.length : 0
}

export function std(x: ArrayLike<number>): number {
  const m = mean(x)
  let s = 0
  for (let i = 0; i < x.length; i++) s += (x[i] - m) ** 2
  return x.length ? Math.sqrt(s / x.length) : 0
}

/**
 * Linear interpolation of irregular samples onto a uniform grid ending at the last sample.
 * An FFT assumes even spacing; webcam frames do not have it.
 */
export function resample(t: number[], v: number[], fs: number, count: number): Float64Array {
  const out = new Float64Array(count)
  const start = t[t.length - 1] - (count - 1) / fs
  let j = 0
  for (let i = 0; i < count; i++) {
    const ti = start + i / fs
    while (j < t.length - 2 && t[j + 1] < ti) j++
    const span = t[j + 1] - t[j]
    const u = span > 0 ? Math.min(1, Math.max(0, (ti - t[j]) / span)) : 0
    out[i] = v[j] + (v[j + 1] - v[j]) * u
  }
  return out
}

type Biquad = [b0: number, b1: number, b2: number, a1: number, a2: number]

/** Second-order Butterworth section via the bilinear transform. */
function butterworth(kind: 'low' | 'high', cutoff: number, fs: number): Biquad {
  const w = (2 * Math.PI * cutoff) / fs
  const alpha = Math.sin(w) / Math.SQRT2
  const c = Math.cos(w)
  const a0 = 1 + alpha
  const edge = kind === 'low' ? 1 - c : 1 + c
  return [edge / 2 / a0, (kind === 'low' ? edge : -edge) / a0, edge / 2 / a0, (-2 * c) / a0, (1 - alpha) / a0]
}

function runBiquad(x: Float64Array, [b0, b1, b2, a1, a2]: Biquad): void {
  let z1 = 0
  let z2 = 0
  for (let i = 0; i < x.length; i++) {
    const y = b0 * x[i] + z1
    z1 = b1 * x[i] - a1 * y + z2
    z2 = b2 * x[i] - a2 * y
    x[i] = y
  }
}

/**
 * Zero-phase band-pass: filter forwards, then backwards, so peaks stay where they happened.
 * The signal is extended by odd reflection to keep edge transients out of the window.
 */
export function bandpass(x: Float64Array, low: number, high: number, fs: number): Float64Array {
  const n = x.length
  const pad = Math.min(n - 1, Math.round(fs * 2))
  const m = mean(x)
  const y = new Float64Array(n + 2 * pad)
  for (let i = 0; i < n; i++) y[pad + i] = x[i] - m
  for (let i = 1; i <= pad; i++) {
    y[pad - i] = 2 * y[pad] - y[pad + i]
    y[pad + n - 1 + i] = 2 * y[pad + n - 1] - y[pad + n - 1 - i]
  }
  const sections = [butterworth('high', low, fs), butterworth('low', high, fs)]
  for (let pass = 0; pass < 2; pass++) {
    for (const s of sections) runBiquad(y, s)
    y.reverse()
  }
  return y.slice(pad, pad + n)
}
