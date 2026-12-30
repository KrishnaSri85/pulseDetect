/**
 * Monte Carlo benchmark on SIMULATED signals. Writes src/data/benchmark.json, shown on the
 * Evidence page. This measures the maths and the release checks, not accuracy on people.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { Session } from '../src/dsp/session.ts'
import { rng, SIM_DEFAULTS, Simulator, type SimSettings } from '../src/dsp/simulate.ts'

const TRIALS = isMainThread ? Number(process.argv[2] ?? 60) : (workerData.trials as number)
const SECONDS = 24

const conditions: { name: string; truth: boolean; set: Partial<SimSettings> }[] = [
  { name: 'Still, good light', truth: true, set: {} },
  { name: 'Dark skin', truth: true, set: { reflectance: 0.1, pulse: 0.002 } },
  { name: 'Weak pulse', truth: true, set: { pulse: 0.0015 } },
  { name: 'Noisy camera', truth: true, set: { noise: 0.5 } },
  { name: 'Slow, uneven camera (18 fps)', truth: true, set: { fps: 18, jitter: 0.5 } },
  { name: 'Steady 15 fps, as v1 assumed', truth: true, set: { fps: 15, jitter: 0 } },
  { name: 'Some movement', truth: true, set: { motion: 0.008 } },
  { name: 'Heavy movement', truth: true, set: { motion: 0.03 } },
  { name: 'Coloured flicker', truth: true, set: { flicker: 0.01 } },
  { name: 'Photograph', truth: false, set: { alive: false } },
  { name: 'Photograph, some movement', truth: false, set: { alive: false, motion: 0.008 } },
  { name: 'Photograph, coloured flicker', truth: false, set: { alive: false, flicker: 0.01 } },
]

function run(c: number) {
  const { name, truth, set } = conditions[c]
  const random = rng(1000 + c)
  let windows = 0
  let shown = 0
  let withinFive = 0
  let v1Shown = 0
  let anyShown = 0
  const err: number[] = []
  const ungated: number[] = []
  const v1: number[] = []
  for (let trial = 0; trial < TRIALS; trial++) {
    const bpm = 50 + random() * 90
    const sim = new Simulator({ ...SIM_DEFAULTS, ...set, bpm, flickerBpm: 50 + random() * 90 }, 7919 * (c + 1) + trial)
    const session = new Session()
    let trialShown = false
    for (let i = 0; i < SECONDS * sim.settings.fps; i++) {
      const { sample, centreMean } = sim.next()
      if (!session.push(sample, centreMean) || sample.t < 14) continue
      windows++
      ungated.push(Math.abs(session.analysis!.candidateBpm - bpm))
      if (session.legacy.bpm !== null) {
        v1Shown++
        v1.push(Math.abs(session.legacy.bpm - bpm))
      }
      const r = session.reading!.bpm
      if (r === null) continue
      shown++
      trialShown = true
      err.push(Math.abs(r - bpm))
      if (Math.abs(r - bpm) <= 5) withinFive++
    }
    if (trialShown) anyShown++
  }
  const avg = (x: number[]) => (truth && x.length ? +(x.reduce((a, b) => a + b, 0) / x.length).toFixed(2) : null)
  return {
    name, truth, windows,
    shownPct: +((100 * shown) / windows).toFixed(1),
    trialsShownPct: +((100 * anyShown) / TRIALS).toFixed(1),
    mae: avg(err),
    withinFivePct: truth && shown ? +((100 * withinFive) / shown).toFixed(1) : null,
    ungatedMae: avg(ungated),
    v1ShownPct: +((100 * v1Shown) / windows).toFixed(1),
    v1Mae: avg(v1),
  }
}

if (isMainThread) {
  // One condition per worker, on at most half the cores. Seeds are fixed per condition, so
  // results do not depend on scheduling.
  const rows: ReturnType<typeof run>[] = []
  let next = 0
  const lane = async () => {
    while (next < conditions.length) {
      const c = next++
      rows[c] = await new Promise((resolve, reject) => {
        new Worker(new URL(import.meta.url), { workerData: { c, trials: TRIALS } }).once('message', resolve).once('error', reject)
      })
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() >> 1) }, lane))
  mkdirSync('src/data', { recursive: true })
  writeFileSync('src/data/benchmark.json', JSON.stringify({ trials: TRIALS, seconds: SECONDS, rows }, null, 2) + '\n')
  console.table(rows)
} else {
  parentPort!.postMessage(run(workerData.c))
}
