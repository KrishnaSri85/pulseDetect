import { bandpass, mean, std } from './filters.ts'
import type { Method } from './types.ts'

/** Uniformly sampled colour channels: [r, g, b]. */
export type Channels = [Float64Array, Float64Array, Float64Array]

/** Heart rates considered: 42-210 BPM. */
export const BAND = { low: 0.7, high: 3.5 }
const WINDOW_SECONDS = 1.6

/**
 * Plane-Orthogonal-to-Skin. Wang et al. 2017, IEEE TBME 64(7).
 *
 * Within a short window each channel is divided by its own mean, which cancels skin tone and
 * lamp colour. Brightness changes then move all three channels together, along (1,1,1). Both
 * axes below are perpendicular to (1,1,1), so brightness changes vanish and blood colour stays.
 */
export function pos([r, g, b]: Channels, fs: number): Float64Array {
  const n = r.length
  const len = Math.ceil(WINDOW_SECONDS * fs)
  const out = new Float64Array(n)
  const x = new Float64Array(len)
  const y = new Float64Array(len)
  for (let start = 0; start + len <= n; start++) {
    let mr = 0
    let mg = 0
    let mb = 0
    for (let i = start; i < start + len; i++) {
      mr += r[i]
      mg += g[i]
      mb += b[i]
    }
    // Reciprocal means. `|| 1` guards a completely black window.
    mr = len / (mr || 1)
    mg = len / (mg || 1)
    mb = len / (mb || 1)
    // After normalising, every channel has mean 1, so x and y have mean 0 by construction.
    let xx = 0
    let yy = 0
    for (let i = 0; i < len; i++) {
      const rn = r[start + i] * mr
      const gn = g[start + i] * mg
      const bn = b[start + i] * mb
      x[i] = gn - bn
      y[i] = gn + bn - 2 * rn
      xx += x[i] * x[i]
      yy += y[i] * y[i]
    }
    const alpha = yy > 0 ? Math.sqrt(xx / yy) : 0
    for (let i = 0; i < len; i++) out[start + i] += x[i] + alpha * y[i]
  }
  return out
}

/**
 * CHROM. de Haan & Jeanne 2013, IEEE TBME 60(10).
 * Builds two chrominance signals and subtracts the part they share, using half-overlapping
 * Hann windows. It rests on a different assumption (a standardised skin tone) from POS, so
 * agreement between the two carries information.
 */
export function chrom([r, g, b]: Channels, fs: number): Float64Array {
  const n = r.length
  const half = Math.ceil((WINDOW_SECONDS * fs) / 2)
  const len = half * 2
  const out = new Float64Array(n)
  for (let start = 0; start + len <= n; start += half) {
    const end = start + len
    const mr = mean(r.subarray(start, end)) || 1
    const mg = mean(g.subarray(start, end)) || 1
    const mb = mean(b.subarray(start, end)) || 1
    const x = new Float64Array(len)
    const y = new Float64Array(len)
    for (let i = 0; i < len; i++) {
      const rn = r[start + i] / mr
      const gn = g[start + i] / mg
      const bn = b[start + i] / mb
      x[i] = 3 * rn - 2 * gn
      y[i] = 1.5 * rn + gn - 1.5 * bn
    }
    const xf = bandpass(x, BAND.low, BAND.high, fs)
    const yf = bandpass(y, BAND.low, BAND.high, fs)
    const sy = std(yf)
    const alpha = sy > 0 ? std(xf) / sy : 0
    for (let i = 0; i < len; i++) {
      const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / len)
      // Negated so that all three methods share the polarity of the green channel.
      out[start + i] -= hann * (xf[i] - alpha * yf[i])
    }
  }
  return out
}

/** Baseline: the green channel alone, where haemoglobin absorbs most. No motion rejection. */
export function green([, g]: Channels): Float64Array {
  const m = mean(g) || 1
  return g.map((v) => v / m - 1)
}

/**
 * The two colour axes POS is built from, before it combines them. Both ignore pure brightness.
 * Used for the background control: POS weighs the axes to cancel whatever dominates, so on a
 * wall that shows nothing but a flashing light it would cancel the flash and report calm.
 */
export function chroma([r, g, b]: Channels, fs: number): [Float64Array, Float64Array] {
  const mr = mean(r) || 1
  const mg = mean(g) || 1
  const mb = mean(b) || 1
  // Scaled so both axes have unit length and their amplitudes can be compared.
  const x = g.map((v, i) => (v / mg - b[i] / mb) / Math.SQRT2)
  const y = g.map((v, i) => (v / mg + b[i] / mb - (2 * r[i]) / mr) / Math.sqrt(6))
  return [bandpass(x, BAND.low, BAND.high, fs), bandpass(y, BAND.low, BAND.high, fs)]
}

export function extract(method: Method, channels: Channels, fs: number): Float64Array {
  const raw = method === 'pos' ? pos(channels, fs) : method === 'chrom' ? chrom(channels, fs) : green(channels)
  return bandpass(raw, BAND.low, BAND.high, fs)
}
