/**
 * Replays a signal saved by the app ("Save signal") through the same pipeline, offline.
 *   npm run analyze -- pulsedetect-signal.csv
 *   npm run analyze -- pulsedetect-signal.csv reference.csv 30
 *
 * The second form compares every window with a contact sensor: a CSV with a "ppg" column, one
 * row per video frame, at the given frame rate. The reference rate for a window is the
 * spectral peak of the PPG over the same 12 seconds.
 */
import { readFileSync } from 'node:fs'
import { WINDOW } from '../src/dsp/analyze.ts'
import { BAND } from '../src/dsp/extract.ts'
import { bandpass } from '../src/dsp/filters.ts'
import { Session } from '../src/dsp/session.ts'
import { spectrum } from '../src/dsp/spectrum.ts'
import type { RGB } from '../src/dsp/types.ts'

const [path, ppgPath, ppgRate] = process.argv.slice(2)
if (!path) {
  console.error('Usage: npm run analyze -- <signal.csv> [reference.csv <frames per second>]')
  process.exit(1)
}
let referenceAt: ((t: number) => number) | null = null
if (ppgPath) {
  const rate = Number(ppgRate)
  const lines = readFileSync(ppgPath, 'utf8').trim().split('\n')
  const column = lines[0].split(',').indexOf('ppg')
  if (!(rate > 0) || column < 0) throw new Error('The reference needs a "ppg" column and a frame rate.')
  const ppg = Float64Array.from(lines.slice(1), (l) => Number(l.split(',')[column]))
  referenceAt = (t) => {
    const window = ppg.slice(Math.max(0, Math.round((t - WINDOW) * rate)), Math.round(t * rate))
    return spectrum(bandpass(window, BAND.low, BAND.high, rate), rate).peakBpm
  }
}

const session = new Session()
const errors: { candidate: number[]; released: number[] } = { candidate: [], released: [] }
let released = 0
let analyses = 0
for (const line of readFileSync(path, 'utf8').trim().split('\n').slice(1)) {
  const cells = line.split(',')
  const v = cells.map(Number)
  const updated = session.push({
    t: v[0],
    regions: [v.slice(1, 4), v.slice(4, 7), v.slice(7, 10)] as RGB[],
    control: cells[10] === '' ? null : (v.slice(10, 13) as RGB),
    face: { x: v[13], y: v[14] },
    clipped: v[15],
  })
  if (!updated) continue
  analyses++
  const a = session.analysis!
  const bpm = session.reading!.bpm
  if (bpm !== null) released++
  const reference = referenceAt?.(a.t)
  if (reference !== undefined) {
    errors.candidate.push(Math.abs(a.candidateBpm - reference))
    if (bpm !== null) errors.released.push(Math.abs(bpm - reference))
  }
  const failed = a.checks.filter((c) => c.pass === false).map((c) => `${c.id} ${c.value}`)
  console.log(
    `${a.t.toFixed(1).padStart(6)} s  candidate ${a.candidateBpm.toFixed(1).padStart(5)}  snr ${a.snrDb.toFixed(1).padStart(5)} dB  ` +
      (reference !== undefined ? `reference ${reference.toFixed(1).padStart(5)}  ` : '') +
      (bpm !== null ? `released ${bpm.toFixed(1)}` : failed.length ? `withheld: ${failed.join(', ')}` : 'settling'),
  )
}
const mae = (x: number[]) => (x.length ? `${(x.reduce((a, b) => a + b, 0) / x.length).toFixed(2)} BPM over ${x.length} windows` : 'none')
console.log(`\nReleased ${released} of ${analyses} analyses.`)
if (referenceAt) {
  console.log(`Mean absolute error, all candidates: ${mae(errors.candidate)}`)
  console.log(`Mean absolute error, released:       ${mae(errors.released)}`)
  console.log('Windows overlap heavily, so they are not independent measurements.')
}
