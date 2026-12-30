import type { Session } from '../dsp/session.ts'

export interface Entry {
  t: number
  bpm: number | null
  candidate: number
  v1: number | null
  truth: number | null
}

/** Appends the session's newest result to the history shown on the record strip. */
export function record(history: Entry[], session: Session, truth: number | null = null): void {
  const { reading, analysis } = session
  if (!reading || !analysis) return
  history.push({ t: reading.t, bpm: reading.bpm, candidate: analysis.candidateBpm, v1: session.legacy.bpm, truth })
}

export function download(name: string, rows: (string | number | null)[][]): void {
  const blob = new Blob([rows.map((r) => r.map((v) => v ?? '').join(',')).join('\n') + '\n'], { type: 'text/csv' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
