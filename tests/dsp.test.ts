import { describe, expect, it } from 'vitest'
import { analyze, FS, type CheckId } from '../src/dsp/analyze.ts'
import { extract, pos, type Channels } from '../src/dsp/extract.ts'
import { fft } from '../src/dsp/fft.ts'
import { bandpass, resample, std } from '../src/dsp/filters.ts'
import { LegacyEstimator } from '../src/dsp/legacy.ts'
import { GRID, pulseMap } from '../src/dsp/pulsemap.ts'
import { Session } from '../src/dsp/session.ts'
import { SIM_DEFAULTS, Simulator, type SimSettings } from '../src/dsp/simulate.ts'
import { spectrum } from '../src/dsp/spectrum.ts'

const sine = (hz: number, n: number, fs = FS) => Float64Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * hz * i) / fs))

function simulate(set: Partial<SimSettings>, seconds = 22, seed = 3) {
  const sim = new Simulator({ ...SIM_DEFAULTS, ...set }, seed)
  const session = new Session()
  let t = 0
  while (t < seconds) {
    const { sample, centreMean } = sim.next()
    t = sample.t
    session.push(sample, centreMean)
  }
  return session
}
const failed = (s: Session): CheckId[] => s.analysis!.checks.filter((c) => c.pass === false).map((c) => c.id)

describe('fft', () => {
  it('matches a direct DFT', () => {
    const x = Float64Array.from({ length: 16 }, (_, i) => Math.sin(i * 1.3) + 0.2 * i)
    const re = x.slice()
    const im = new Float64Array(16)
    fft(re, im)
    for (let k = 0; k < 16; k++) {
      let r = 0
      let j = 0
      x.forEach((v, n) => {
        r += v * Math.cos((2 * Math.PI * k * n) / 16)
        j -= v * Math.sin((2 * Math.PI * k * n) / 16)
      })
      expect(re[k]).toBeCloseTo(r, 9)
      expect(im[k]).toBeCloseTo(j, 9)
    }
  })
  it('rejects lengths that are not a power of two', () => {
    expect(() => fft(new Float64Array(12), new Float64Array(12))).toThrow()
  })
})

describe('filters', () => {
  it('resamples irregular samples of a line exactly', () => {
    const t = [0, 0.1, 0.15, 0.4, 0.5, 1]
    const y = resample(t, t.map((v) => 3 * v + 1), 10, 11)
    y.forEach((v, i) => expect(v).toBeCloseTo(3 * (i / 10) + 1, 9))
  })
  it('passes heart rates without delay and removes drift and fast noise', () => {
    const inBand = sine(1.2, 360)
    const kept = bandpass(inBand, 0.7, 3.5, FS)
    expect(std(kept) / std(inBand)).toBeGreaterThan(0.8)
    let same = 0
    kept.forEach((v, i) => (same += v * inBand[i]))
    expect(same / (std(kept) * std(inBand) * 360)).toBeGreaterThan(0.98)
    expect(std(bandpass(sine(0.1, 360), 0.7, 3.5, FS))).toBeLessThan(0.05)
    expect(std(bandpass(sine(12, 360), 0.7, 3.5, FS))).toBeLessThan(0.05)
  })
})

describe('spectrum', () => {
  it.each([48, 60, 72.5, 101.3, 140, 195])('locates a %d BPM sine within 0.5 BPM', (bpm) => {
    expect(Math.abs(spectrum(sine(bpm / 60, 360), FS).peakBpm - bpm)).toBeLessThan(0.5)
  })
})

describe('extraction', () => {
  it('POS cancels brightness changes that reach all channels equally', () => {
    const light = sine(1.2, 360).map((v) => 1 + 0.05 * v)
    const c: Channels = [light.map((v) => 180 * v), light.map((v) => 120 * v), light.map((v) => 100 * v)]
    expect(std(pos(c, FS))).toBeLessThan(1e-9)
    expect(std(extract('green', c, FS))).toBeGreaterThan(0.01) // green alone is fooled
  })
  it('all methods share one polarity', () => {
    const p = sine(1.2, 360)
    const c: Channels = [p.map((v) => 180 * (1 + 0.0017 * v)), p.map((v) => 120 * (1 + 0.004 * v)), p.map((v) => 100 * (1 + 0.0027 * v))]
    for (const m of ['pos', 'chrom', 'green'] as const) {
      let dot = 0
      extract(m, c, FS).forEach((v, i) => (dot += v * p[i]))
      expect(dot, m).toBeGreaterThan(0)
    }
  })
  it('survives a completely black input', () => {
    const z = () => new Float64Array(360)
    for (const m of ['pos', 'chrom', 'green'] as const) expect(extract(m, [z(), z(), z()], FS).every(Number.isFinite)).toBe(true)
  })
})

describe('pipeline on simulated subjects', () => {
  it.each([50, 65, 80, 110, 150, 175])('releases %d BPM within 3 BPM', (bpm) => {
    const { reading } = simulate({ bpm })
    expect(reading!.bpm).not.toBeNull()
    expect(Math.abs(reading!.bpm! - bpm)).toBeLessThan(3)
  })
  it('uses real timestamps, so camera speed does not change the answer', () => {
    for (const fps of [18, 24, 30, 60]) expect(Math.abs(simulate({ fps, jitter: 0.5 }).reading!.bpm! - 72), `${fps} fps`).toBeLessThan(3)
  })
  it('withholds for a photograph', () => {
    expect(simulate({ alive: false }).reading!.bpm).toBeNull()
  })
  it('blames the light when a flashing screen imitates a pulse', () => {
    const s = simulate({ alive: false, flicker: 0.01, flickerBpm: 96 })
    expect(Math.abs(s.analysis!.candidateBpm - 96)).toBeLessThan(3)
    expect(failed(s)).toContain('control')
    expect(s.reading!.bpm).toBeNull()
  })
  it('is not alarmed when auto-exposure makes the wall change brightness', () => {
    const sim = new Simulator(SIM_DEFAULTS, 4)
    const session = new Session()
    for (let i = 0; i < 660; i++) {
      const { sample } = sim.next()
      const k = 1 + 0.004 * Math.sin((2 * Math.PI * 72 * sample.t) / 60)
      session.push({ ...sample, control: sample.control!.map((v) => v * k) as [number, number, number] })
    }
    expect(failed(session)).not.toContain('control')
  })
  it('withholds for a moving head, a slow camera and a frozen camera', () => {
    expect(failed(simulate({ motion: 0.03 }))).toContain('motion')
    expect(failed(simulate({ fps: 10 }))).toContain('timing')
    const s = simulate({}, 20)
    const samples = s.samples.filter((x) => x.t < 14 || x.t > 14.6)
    expect(analyze(samples)!.checks.find((c) => c.id === 'timing')!.pass).toBe(false)
  })
  it('reports the control as unavailable, not passed, when no wall is visible', () => {
    const samples = simulate({}).samples.map((s) => ({ ...s, control: null }))
    expect(analyze(samples)!.checks.find((c) => c.id === 'control')!.pass).toBeNull()
  })
})

describe('session', () => {
  it('says nothing before eight seconds, or before the estimate has held', () => {
    expect(simulate({}, 6).analysis).toBeNull()
    const early = simulate({}, 9)
    expect(early.analysis).not.toBeNull()
    expect(early.reading!.bpm).toBeNull()
  })
  it('ignores repeated and out-of-order frames', () => {
    const s = simulate({}, 2)
    const n = s.samples.length
    s.push(s.samples[n - 1])
    s.push(s.samples[0])
    expect(s.samples.length).toBe(n)
  })
  it('forgets everything on reset', () => {
    const s = simulate({})
    s.reset()
    expect([s.samples.length, s.analysis, s.reading]).toEqual([0, null, null])
  })
})

describe('pulse map', () => {
  it('finds the cell that carries the pulse, with the right sign and size', () => {
    const pulse = sine(1.2, 361) // up means more blood, so the skin gets darker
    const frames = Array.from({ length: 361 }, (_, i) => {
      const cells = new Float32Array(GRID.cols * GRID.rows).fill(100)
      cells[20] = 100 * (1 - 0.01 * pulse[i])
      return { t: i / FS, cells }
    })
    const map = pulseMap(frames, pulse, 12)
    expect(map[20]).toBeCloseTo(0.01 / Math.SQRT2, 4)
    expect(Math.abs(map[21])).toBeLessThan(1e-6)
  })
})

describe('v1, preserved', () => {
  const run = (bpm: number, fps: number) => {
    const v1 = new LegacyEstimator()
    for (let i = 0; i < fps * 30; i++) v1.push(100 + Math.sin((2 * Math.PI * bpm * i) / 60 / fps))
    return v1.bpm!
  }
  it('is far off at the 30 fps most cameras deliver, and still off at the 15 fps it assumed', () => {
    const rates = [62, 68, 74, 80, 86, 92, 98, 104, 110, 116]
    const error = (fps: number) => rates.reduce((a, bpm) => a + Math.abs(run(bpm, fps) - bpm), 0) / rates.length
    expect(error(30)).toBeGreaterThan(10)
    expect(error(15)).toBeGreaterThan(3)
  })
})
