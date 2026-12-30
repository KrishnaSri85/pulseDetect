import { useState } from 'react'
import type { Reading } from '../dsp/session.ts'
import { download } from './bench.ts'

interface Pair { reference: number; bpm: number | null; how: string }

/** Lets people measure the instrument against themselves, including when it stays silent. */
export function Reference({ reading }: { reading: Reading | null }) {
  const [taps, setTaps] = useState<number[]>([])
  const [typed, setTyped] = useState('')
  const [pairs, setPairs] = useState<Pair[]>([])

  const tapped = taps.length >= 16 ? (60000 * (taps.length - 1)) / (taps.at(-1)! - taps[0]) : null
  const value = Number(typed)
  const valid = typed !== '' && value >= 30 && value <= 220

  function tap() {
    const now = performance.now()
    setTaps((t) => (t.length && now - t.at(-1)! > 3000 ? [now] : [...t, now].slice(-31)))
  }
  function log(reference: number, how: string) {
    setPairs((p) => [...p, { reference, bpm: reading?.bpm ?? null, how }])
    setTaps([])
    setTyped('')
  }

  const errors = pairs.filter((p) => p.bpm !== null).map((p) => p.bpm! - p.reference)
  const avg = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length

  return (
    <section className="row">
      <div className="row-text">
        <h2>Check it against yourself</h2>
        <p>Find the pulse in your wrist and tap along for 16 beats, or type a reading from a pulse oximeter. Pairs stay on this page until you leave it.</p>
      </div>
      <div className="row-body reference">
        <div className="actions">
          <button onClick={tap}>Tap on each beat ({taps.length})</button>
          {tapped !== null && <button className="primary" onClick={() => log(tapped, 'tapped')}>Log {tapped.toFixed(0)} BPM</button>}
        </div>
        <form className="actions" onSubmit={(e) => {
          e.preventDefault()
          if (valid) log(value, 'device')
        }}>
          <label>Device reading <input inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="72" /></label>
          <button disabled={!valid}>Log device reading</button>
        </form>
        {pairs.length === 0 ? <p className="empty">No comparisons yet. Readings withheld at the time are logged too, because they count.</p> : (
          <>
            <div className="scroll">
              <table>
                <thead><tr><th>Reference</th><th>pulseDetect</th><th>Difference</th></tr></thead>
                <tbody>
                  {pairs.map((p, i) => (
                    <tr key={i}>
                      <td>{p.reference.toFixed(0)} BPM ({p.how})</td>
                      <td>{p.bpm === null ? 'withheld' : `${p.bpm.toFixed(0)} BPM`}</td>
                      <td>{p.bpm === null ? '–' : `${(p.bpm - p.reference).toFixed(1)}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              {errors.length > 0 && <>Mean absolute error {avg(errors.map(Math.abs)).toFixed(1)} BPM, bias {avg(errors).toFixed(1)} BPM. </>}
              Released {errors.length} of {pairs.length}.{errors.length < 10 && ' Too few pairs to conclude much.'}
            </p>
            <button onClick={() => download('pulsedetect-comparison.csv', [['reference_bpm', 'pulsedetect_bpm', 'reference_method'], ...pairs.map((p) => [p.reference, p.bpm, p.how])])}>
              Save comparison (CSV)
            </button>
          </>
        )}
      </div>
    </section>
  )
}
