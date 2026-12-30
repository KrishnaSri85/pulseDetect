import type { RGB, Sample } from './types.ts'

/**
 * A synthetic subject with a known heart rate. It follows the dichromatic skin model used to
 * derive POS: colour = light x (skin + pulse) + surface reflection + sensor noise. Good for
 * testing the maths and showing failure modes. It says nothing about accuracy on people.
 */
export interface SimSettings {
  bpm: number
  /** false: a photograph. Same colours, no pulse. */
  alive: boolean
  /** Peak pulse size in green as a fraction of skin brightness. Real faces: roughly 0.1-1%. */
  pulse: number
  /** Skin reflectance, 0 (dark) to 1 (light). Less light returned means a weaker signal. */
  reflectance: number
  /** Head movement amplitude as a fraction of face width. */
  motion: number
  /** Relative brightness change of a pulsing coloured light, and its rate. */
  flicker: number
  flickerBpm: number
  /** Sensor noise left after averaging a region, in 0-255 units. */
  noise: number
  fps: number
  /** Random variation of frame spacing, as a fraction of the frame period. */
  jitter: number
}

export const SIM_DEFAULTS: SimSettings = {
  bpm: 72, alive: true, pulse: 0.004, reflectance: 0.7, motion: 0.002,
  flicker: 0, flickerBpm: 96, noise: 0.12, fps: 30, jitter: 0.15,
}

export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = Math.imul(a ^ (a >>> 15), 1 | a)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

/** Relative pulse strength per channel under white light (Wang et al. 2017). */
const PULSE_VECTOR: RGB = [0.33, 0.77, 0.53]
/** Tint of the flickering light: a bluish screen, so it does not cancel as pure brightness. */
const FLICKER_VECTOR: RGB = [0.4, 0.8, 1]
const REGION_GAIN = [1, 0.8, 0.85]
const REGION_SHADE = [1, 0.92, 0.86]

export class Simulator {
  settings: SimSettings
  private t = 0
  private phase = 0
  private random: () => number
  private wander = [0, 0, 0]

  constructor(settings: SimSettings, seed = 1) {
    this.settings = settings
    this.random = rng(seed)
  }

  private gauss(): number {
    return Math.sqrt(-2 * Math.log(1 - this.random())) * Math.cos(2 * Math.PI * this.random())
  }

  /** Advances one frame. `centreMean` is what v1 would have seen. */
  next(): { sample: Sample; centreMean: number; pulse: number } {
    const s = this.settings
    const dt = (1 / s.fps) * (1 + s.jitter * (this.random() - 0.5) * 2)
    this.t += dt
    const t = this.t
    // Breathing speeds the heart up and slows it down slightly.
    this.phase += 2 * Math.PI * (s.bpm / 60) * dt * (1 + 0.02 * Math.sin(2 * Math.PI * 0.25 * t))
    const p = Math.sin(this.phase) + 0.35 * Math.sin(2 * this.phase - 0.9)
    const beat = s.alive ? -p * s.pulse : 0 // more blood, less light

    // Movement: a slow sway plus correlated wander in the heart-rate band.
    this.wander = this.wander.map((w) => w * Math.exp(-dt / 0.25) + this.gauss() * Math.sqrt(1 - Math.exp(-dt / 0.125)))
    const move = s.motion * this.wander[0]
    const x = 2 + s.motion * 2 * Math.sin(2 * Math.PI * 0.12 * t) + move
    const y = 1.5 + s.motion * this.wander[1]

    const flicker = s.flicker * Math.sin((2 * Math.PI * s.flickerBpm * t) / 60)
    const light = 1 + 0.004 * Math.sin(2 * Math.PI * 0.05 * t)
    const k = 0.25 + 0.75 * s.reflectance
    const skin: RGB = [205 * k, 150 * k * (0.85 + 0.15 * s.reflectance), 128 * k * (0.8 + 0.2 * s.reflectance)]

    const regions = REGION_GAIN.map((gain, r) => {
      const shading = 1 + 1.5 * move * (r === 1 ? 1 : r === 2 ? -1 : 0.4)
      const shine = 40 * s.motion * this.wander[2] * (r === 0 ? 1 : 0.5)
      return skin.map((c, i) =>
        c * REGION_SHADE[r] * light * shading * (1 + (beat * gain * PULSE_VECTOR[i]) / PULSE_VECTOR[1] + flicker * FLICKER_VECTOR[i])
          + shine + this.gauss() * s.noise) as RGB
    })
    const control = [118, 124, 130].map((c, i) => c * light * (1 + flicker * FLICKER_VECTOR[i]) + this.gauss() * s.noise) as RGB
    const all = regions.flat()
    return {
      sample: { t, regions, control, face: { x, y }, clipped: 0 },
      centreMean: 0.6 * (all.reduce((a, b) => a + b, 0) / all.length) + 0.4 * ((control[0] + control[1] + control[2]) / 3),
      pulse: s.alive ? p : 0,
    }
  }
}
