import { fft } from './fft.ts'
import { BAND } from './extract.ts'

const FFT_SIZE = 2048
const hann = new Map<number, Float64Array>()
function hannWindow(n: number): Float64Array {
  let w = hann.get(n)
  if (!w) {
    w = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)))
    if (hann.size > 256) hann.clear()
    hann.set(n, w)
  }
  return w
}
/** Half-width of a spectral peak, about the main lobe of a 12 s Hann window. */
const PEAK_HALF_WIDTH = 0.15

export interface Spectrum {
  /** Frequencies inside the heart-rate band, in BPM. */
  bpm: Float64Array
  power: Float64Array
  /** Interpolated position of the highest peak. */
  peakBpm: number
  /** Power at the peak and its first harmonic against everything else in band. */
  snrDb: number
}

/**
 * Hann-windowed periodogram restricted to the heart-rate band.
 * Zero-padding draws the curve more finely; it does not improve true resolution, which is
 * set by window length (1 / 12 s = 5 BPM).
 */
export function spectrum(x: Float64Array, fs: number): Spectrum {
  const re = new Float64Array(FFT_SIZE)
  const im = new Float64Array(FFT_SIZE)
  const n = Math.min(x.length, FFT_SIZE)
  const w = hannWindow(n)
  for (let i = 0; i < n; i++) re[i] = x[i] * w[i]
  fft(re, im)

  const df = fs / FFT_SIZE
  const first = Math.ceil(BAND.low / df)
  const last = Math.floor(BAND.high / df)
  const bpm = new Float64Array(last - first + 1)
  const power = new Float64Array(last - first + 1)
  let k = 0
  for (let i = 0; i < power.length; i++) {
    const j = first + i
    bpm[i] = j * df * 60
    power[i] = re[j] ** 2 + im[j] ** 2
    if (power[i] > power[k]) k = i
  }

  // Fit a parabola through the top three bins to locate the peak between them.
  let shift = 0
  if (k > 0 && k < power.length - 1) {
    const [a, b, c] = [power[k - 1], power[k], power[k + 1]]
    const curve = a - 2 * b + c
    if (curve < 0) shift = (0.5 * (a - c)) / curve
  }
  const peakBpm = bpm[k] + shift * df * 60
  return { bpm, power, peakBpm, snrDb: snr(bpm, power, peakBpm) }
}

/** Signal-to-noise ratio as defined by de Haan & Jeanne (2013), in decibels. */
function snr(bpm: Float64Array, power: Float64Array, peak: number): number {
  let signal = 0
  let noise = 0
  const half = PEAK_HALF_WIDTH * 60
  for (let i = 0; i < bpm.length; i++) {
    const near = Math.abs(bpm[i] - peak) <= half || Math.abs(bpm[i] - 2 * peak) <= half
    if (near) signal += power[i]
    else noise += power[i]
  }
  if (signal <= 0) return -Infinity
  return 10 * Math.log10(signal / Math.max(noise, signal * 1e-6))
}

/** RMS amplitude of the spectrum close to one frequency. */
export function amplitudeNear(s: Spectrum, bpm: number): number {
  let p = 0
  for (let i = 0; i < s.bpm.length; i++) if (Math.abs(s.bpm[i] - bpm) <= PEAK_HALF_WIDTH * 60) p += s.power[i]
  return Math.sqrt(p)
}
