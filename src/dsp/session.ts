import { analyze, WINDOW, type Analysis } from './analyze.ts'
import { LegacyEstimator } from './legacy.ts'
import type { Sample } from './types.ts'

export const ANALYSIS_INTERVAL = 0.5
/** Consecutive estimates that must agree: 4 s at two analyses per second. */
export const HISTORY = 8

export interface Reading {
  t: number
  /** null when any release check failed. */
  bpm: number | null
  spreadBpm: number
}

/**
 * Turns a stream of samples into readings. Knows nothing about where samples come from, so
 * the camera, the simulator, the tests and the benchmark all exercise the same code.
 */
export class Session {
  samples: Sample[] = []
  analysis: Analysis | null = null
  reading: Reading | null = null
  readonly legacy = new LegacyEstimator()
  private candidates: number[] = []
  private nextAnalysis = -Infinity

  /** Returns true when a new analysis is available. */
  push(sample: Sample, centreMean?: number): boolean {
    const last = this.samples.at(-1)
    if (last && sample.t <= last.t) return false // duplicate or out-of-order frame
    this.samples.push(sample)
    while (this.samples[0].t < sample.t - WINDOW - 1) this.samples.shift()
    if (centreMean !== undefined) this.legacy.push(centreMean)
    if (sample.t < this.nextAnalysis) return false
    this.nextAnalysis = sample.t + ANALYSIS_INTERVAL

    this.analysis = analyze(this.samples, this.candidates)
    if (!this.analysis) return false
    this.candidates = [...this.candidates, this.analysis.candidateBpm].slice(-(HISTORY - 1))
    const settled = this.candidates.length === HISTORY - 1
    const ok = settled && this.analysis.checks.every((c) => c.pass !== false)
    this.reading = {
      t: sample.t,
      // Not smoothed further: the 12 s window already averages, and more would lag real changes.
      bpm: ok ? this.analysis.candidateBpm : null,
      spreadBpm: this.analysis.spreadBpm,
    }
    return true
  }

  /** Forget the signal, for example after the face was lost. A window must never span a gap. */
  reset(): void {
    this.samples = []
    this.analysis = null
    this.reading = null
    this.candidates = []
    this.nextAnalysis = -Infinity
  }
}
