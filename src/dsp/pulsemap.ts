import { FS } from './analyze.ts'

export const GRID = { cols: 14, rows: 18 }

export interface GridFrame {
  t: number
  /** Mean green value of each cell, in face-aligned coordinates, row by row. */
  cells: Float32Array
}

/**
 * Where on the face is the pulse? A lock-in measurement: project each cell's brightness onto
 * the pulse waveform found by the main pipeline. The result is the size of the in-phase
 * change, as a fraction of the cell's brightness. Unrelated changes average towards zero.
 *
 * `pulse` is sampled at FS and ends at time `end`; upwards means more blood, i.e. darker.
 */
export function pulseMap(frames: GridFrame[], pulse: Float64Array, end: number): Float32Array {
  const n = GRID.cols * GRID.rows
  const start = end - (pulse.length - 1) / FS
  const used = frames.filter((f) => f.t >= start && f.t <= end)
  const out = new Float32Array(n)
  if (used.length < 32) return out

  const ref = used.map((f) => pulse[Math.min(pulse.length - 1, Math.round((f.t - start) * FS))])
  const refMean = ref.reduce((a, b) => a + b, 0) / ref.length
  const energy = ref.reduce((a, v) => a + (v - refMean) ** 2, 0)
  if (energy === 0) return out
  // Scale to RMS so the result reads as a brightness change rather than a regression slope.
  const rms = Math.sqrt(energy / ref.length)
  for (let c = 0; c < n; c++) {
    let m = 0
    let dot = 0
    for (let i = 0; i < used.length; i++) {
      m += used[i].cells[c]
      dot += used[i].cells[c] * (ref[i] - refMean)
    }
    m /= used.length
    out[c] = m > 0 ? ((-dot / energy) * rms) / m : 0
  }
  return out
}
