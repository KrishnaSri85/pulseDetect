import { bandpass, resample, std } from './filters.ts'
import { BAND, chroma, extract, type Channels } from './extract.ts'
import { amplitudeNear, spectrum, type Spectrum } from './spectrum.ts'
import { REGION_NAMES, type Method, type RGB, type Sample } from './types.ts'

/** Uniform rate used internally. Interpolation maps any camera rate onto it. */
export const FS = 30
export const WINDOW = 12
export const MIN_WINDOW = 8

/**
 * Release thresholds. A reading is shown only if every check passes. They were set with
 * scripts/benchmark.ts by looking at how often pulse-free input slips through; see docs.
 */
export const LIMITS = {
  minFps: 14, // lets a nominal 15 fps camera through
  maxGap: 0.35,
  maxClipped: 0.1,
  maxMotion: 0.012,
  minSnrDb: 2,
  agreeBpm: 6,
  maxControlRatio: 0.5,
  maxDriftBpm: 8,
}

export type CheckId =
  | 'window' | 'timing' | 'exposure' | 'motion' | 'snr' | 'regions' | 'methods' | 'control' | 'stability'

export interface Check {
  id: CheckId
  label: string
  value: string
  limit: string
  /** null: could not be evaluated, for example no background visible. */
  pass: boolean | null
  /** What the person can do about a failure. */
  advice: string
}

export interface Analysis {
  t: number
  seconds: number
  fps: number
  /** Best estimate, whether or not it is fit to show. */
  candidateBpm: number
  snrDb: number
  /** Largest disagreement among the sources that back the estimate. Not a confidence interval. */
  spreadBpm: number
  checks: Check[]
  /** Fused, band-passed POS signal; upwards means more blood in the skin. */
  pulse: Float64Array
  spectra: Record<Method, Spectrum>
  regions: { name: string; bpm: number; snrDb: number; weight: number }[]
  /** Forehead colour, for display. */
  raw: Channels
}

function channels(t: number[], values: RGB[], count: number): Channels {
  return [0, 1, 2].map((c) => resample(t, values.map((v) => v[c]), FS, count)) as Channels
}

function fuse(signals: Float64Array[], weights: number[]): Float64Array {
  const out = new Float64Array(signals[0].length)
  signals.forEach((s, k) => {
    const scale = weights[k] / (std(s) || 1)
    for (let i = 0; i < out.length; i++) out[i] += s[i] * scale
  })
  return out
}

/** Analyses the most recent WINDOW seconds. Returns null until MIN_WINDOW seconds exist. */
export function analyze(all: Sample[], recentCandidates: number[] = []): Analysis | null {
  if (all.length < 2) return null
  const end = all[all.length - 1].t
  const samples = all.filter((s) => s.t >= end - WINDOW - 1e-6)
  const t = samples.map((s) => s.t)
  const seconds = end - t[0]
  if (samples.length < 32 || seconds < MIN_WINDOW) return null

  const count = Math.floor(seconds * FS + 1e-6) + 1
  let gap = 0
  for (let i = 1; i < t.length; i++) gap = Math.max(gap, t[i] - t[i - 1])
  const fps = (samples.length - 1) / seconds

  // 1. Extract a pulse from every region with every method.
  const byRegion = REGION_NAMES.map((_, r) => channels(t, samples.map((s) => s.regions[r]), count))
  const signals = {} as Record<Method, Float64Array[]>
  for (const m of ['pos', 'chrom', 'green'] as const) signals[m] = byRegion.map((c) => extract(m, c, FS))

  // 2. Weight regions by how clean their POS spectrum is, then fuse.
  const regionSpectra = signals.pos.map((s) => spectrum(s, FS))
  const linear = regionSpectra.map((s) => 10 ** (Math.max(-20, Math.min(20, s.snrDb)) / 10))
  const total = linear.reduce((a, b) => a + b, 0)
  const weights = linear.map((v) => v / total)
  const pulse = fuse(signals.pos, weights)
  const spectra: Record<Method, Spectrum> = {
    pos: spectrum(pulse, FS),
    chrom: spectrum(fuse(signals.chrom, weights), FS),
    green: spectrum(fuse(signals.green, weights), FS),
  }
  const { peakBpm: candidateBpm, snrDb } = spectra.pos

  // 3. Negative control: how much colour changes at the same rate on something without blood.
  //    Colour, not brightness: auto-exposure reacting to the face makes walls "pulse" in
  //    brightness, which does not reach the POS signal either.
  const controlSamples = samples.map((s) => s.control)
  const hasControl = controlSamples.every((c) => c !== null)
  let controlRatio = 0
  if (hasControl) {
    const wall = chroma(channels(t, controlSamples as RGB[], count), FS).map((c) => spectrum(c, FS))
    if (wall.some((s) => Math.abs(s.peakBpm - candidateBpm) <= LIMITS.agreeBpm)) {
      const size = (axes: Spectrum[]) => Math.hypot(...axes.map((s) => amplitudeNear(s, candidateBpm)))
      const face = Math.max(...byRegion.map((c) => size(chroma(c, FS).map((x) => spectrum(x, FS)))))
      controlRatio = face > 0 ? size(wall) / face : 1
    }
  }

  // 4. Head movement at pulse-like speeds, as a fraction of face width.
  const mx = std(bandpass(resample(t, samples.map((s) => s.face.x), FS, count), BAND.low, BAND.high, FS))
  const my = std(bandpass(resample(t, samples.map((s) => s.face.y), FS, count), BAND.low, BAND.high, FS))
  const motion = Math.hypot(mx, my)

  const clipped = samples.reduce((a, s) => a + s.clipped, 0) / samples.length
  const regionErrors = regionSpectra.map((s) => Math.abs(s.peakBpm - candidateBpm))
  const agreeing = regionErrors.filter((e) => e <= LIMITS.agreeBpm)
  const methodGap = Math.abs(spectra.chrom.peakBpm - candidateBpm)
  const history = [...recentCandidates, candidateBpm]
  const drift = Math.max(...history) - Math.min(...history)

  const pct = (v: number) => `${(v * 100).toFixed(1)}%`
  const checks: Check[] = [
    {
      id: 'window', label: 'Enough signal', value: `${seconds.toFixed(1)} s`, limit: `≥ ${MIN_WINDOW} s`,
      pass: true, advice: 'Stay in view while the window fills.',
    },
    {
      id: 'timing', label: 'Steady frame timing', value: `${fps.toFixed(0)} fps, ${(gap * 1000).toFixed(0)} ms gap`,
      limit: `≥ ${LIMITS.minFps} fps, ≤ ${LIMITS.maxGap * 1000} ms`, pass: fps >= LIMITS.minFps && gap <= LIMITS.maxGap,
      advice: 'Frames are arriving late. Close other camera or video apps, and add light.',
    },
    {
      id: 'exposure', label: 'Skin not over- or underexposed', value: pct(clipped), limit: `≤ ${pct(LIMITS.maxClipped)}`,
      pass: clipped <= LIMITS.maxClipped, advice: 'Skin is too bright or too dark to show small changes. Adjust the light.',
    },
    {
      id: 'motion', label: 'Head still', value: pct(motion), limit: `≤ ${pct(LIMITS.maxMotion)} of face width`,
      pass: motion <= LIMITS.maxMotion, advice: 'Hold your head still and avoid talking.',
    },
    {
      id: 'snr', label: 'Pulse stands out from noise', value: `${snrDb.toFixed(1)} dB`, limit: `≥ ${LIMITS.minSnrDb} dB`,
      pass: snrDb >= LIMITS.minSnrDb, advice: 'No rhythm stands out. Face a soft, steady light and keep still.',
    },
    {
      id: 'regions', label: 'Skin regions agree', value: `${agreeing.length} of ${REGION_NAMES.length}`,
      limit: `≥ 2 within ${LIMITS.agreeBpm} BPM`, pass: agreeing.length >= 2,
      advice: 'Parts of the face disagree. Uncover your forehead and cheeks, and light both sides evenly.',
    },
    {
      id: 'methods', label: 'POS and CHROM agree', value: `${methodGap.toFixed(1)} BPM apart`, limit: `≤ ${LIMITS.agreeBpm} BPM`,
      pass: methodGap <= LIMITS.agreeBpm, advice: 'Two independent methods found different rhythms. Reduce movement.',
    },
    {
      id: 'control', label: 'Background does not pulse', value: hasControl ? pct(controlRatio) : 'no background visible',
      limit: `≤ ${pct(LIMITS.maxControlRatio)} of face`, pass: hasControl ? controlRatio <= LIMITS.maxControlRatio : null,
      advice: 'The wall shows the same rhythm, so this is the lighting. Turn off flickering lamps or screens.',
    },
    {
      id: 'stability', label: 'Estimate holds steady', value: `${drift.toFixed(1)} BPM drift`, limit: `≤ ${LIMITS.maxDriftBpm} BPM`,
      pass: drift <= LIMITS.maxDriftBpm, advice: 'The estimate is still jumping. Keep still a few seconds longer.',
    },
  ]

  return {
    t: end, seconds, fps, candidateBpm, snrDb,
    spreadBpm: Math.max(methodGap <= LIMITS.agreeBpm ? methodGap : 0, ...agreeing),
    checks,
    pulse: pulse.map((v) => -v), // more blood absorbs more green, so flip for display
    spectra,
    regions: regionSpectra.map((s, i) => ({ name: REGION_NAMES[i], bpm: s.peakBpm, snrDb: s.snrDb, weight: weights[i] })),
    raw: byRegion[0],
  }
}
