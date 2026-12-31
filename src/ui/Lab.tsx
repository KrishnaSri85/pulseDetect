import { useEffect, useRef, useState } from 'react'
import { Session } from '../dsp/session.ts'
import { SIM_DEFAULTS, Simulator, type SimSettings } from '../dsp/simulate.ts'
import type { Sample } from '../dsp/types.ts'
import { record, type Entry } from './bench.ts'
import { Face } from './Face.tsx'
import { CheckRail, CheckTable, PulseStrip, Readout, RecordStrip, SignalPath } from './Panels.tsx'

const EXPERIMENTS: { name: string; question: string; expected: string; set: Partial<SimSettings> }[] = [
  { name: 'Steady subject', question: 'A still person in even light. Does it find the right rate?', expected: 'A reading close to the true rate', set: {} },
  { name: 'Photograph', question: 'The same colours, no heartbeat. Does it stay silent?', expected: 'No reading', set: { alive: false } },
  { name: 'Flashing screen', question: 'A photograph lit by a screen flashing 96 times a minute. Is it taken for a pulse?', expected: 'No reading. The background flashes too', set: { alive: false, flicker: 0.01 } },
  { name: 'Moving head', question: 'Movement at the speed of a pulse changes the shading of the skin. Does it notice?', expected: 'No reading, because of movement', set: { motion: 0.03 } },
  { name: 'Dark skin', question: 'Less light returns, and sensor noise stays the same. This is a known fairness problem of the method. What is left?', expected: 'Readings come and go', set: { reflectance: 0.1, pulse: 0.002 } },
]

const SLIDERS: { key: keyof SimSettings; label: string; min: number; max: number; step: number; show: (v: number) => string }[] = [
  { key: 'bpm', label: 'True heart rate', min: 45, max: 180, step: 1, show: (v) => `${v} BPM` },
  { key: 'pulse', label: 'Pulse strength', min: 0.0005, max: 0.01, step: 0.0005, show: (v) => `${(v * 100).toFixed(2)}%` },
  { key: 'reflectance', label: 'Light returned', min: 0, max: 1, step: 0.05, show: (v) => `${Math.round(v * 100)}%` },
  { key: 'motion', label: 'Head movement', min: 0, max: 0.05, step: 0.001, show: (v) => `${(v * 100).toFixed(1)}%` },
  { key: 'flicker', label: 'Flash strength', min: 0, max: 0.03, step: 0.001, show: (v) => `${(v * 100).toFixed(1)}%` },
  { key: 'flickerBpm', label: 'Flash rate', min: 45, max: 180, step: 1, show: (v) => `${v}/min` },
  { key: 'noise', label: 'Sensor noise', min: 0, max: 1, step: 0.02, show: (v) => v.toFixed(2) },
  { key: 'fps', label: 'Camera speed', min: 10, max: 60, step: 1, show: (v) => `${v} fps` },
]

/** Seconds simulated instantly after a change, so its effect shows at once. */
const PREROLL = 24

export function Lab() {
  const [settings, setSettings] = useState(SIM_DEFAULTS)
  const [experiment, setExperiment] = useState<number | null>(0)
  const [, setRevision] = useState(0)
  const bench = useRef<{ session: Session; history: Entry[]; last: Sample | null; rev: number }>(
    { session: new Session(), history: [], last: null, rev: 0 },
  )

  useEffect(() => {
    const sim = new Simulator(settings, 7)
    const session = new Session()
    const history: Entry[] = []
    const b = (bench.current = { session, history, last: null as Sample | null, rev: bench.current.rev + 1 })
    let now = 0
    const advance = () => {
      const { sample, centreMean } = sim.next()
      now = sample.t
      b.last = sample
      if (!session.push(sample, centreMean)) return false
      record(history, session, settings.alive ? settings.bpm : null)
      return true
    }
    while (now < PREROLL) advance()
    setRevision((r) => r + 1)

    let previous = performance.now()
    let target = now
    let id = requestAnimationFrame(function loop(time) {
      target += Math.min(0.1, Math.max(0, (time - previous) / 1000)) // a hidden tab simply pauses
      previous = time
      let updated = false
      while (now < target) updated = advance() || updated
      if (updated) {
        b.rev++
        setRevision((r) => r + 1)
      }
      id = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(id)
  }, [settings])

  const { session, history, last, rev } = bench.current
  const current = experiment === null ? null : EXPERIMENTS[experiment]
  const bpm = session.reading?.bpm ?? null
  return (
    <>
      <div className="lab-head">
        <h1>Lab</h1>
        <p>A simulated person whose pulse you set. The signal goes through the same code as the camera’s, so here the right answer is known.</p>
      </div>
      <div className="experiments" role="group" aria-label="Experiments">
        {EXPERIMENTS.map((p, i) => (
          <button key={p.name} aria-pressed={experiment === i} onClick={() => {
            setExperiment(i)
            setSettings({ ...SIM_DEFAULTS, ...p.set })
          }}>{p.name}</button>
        ))}
      </div>
      <p className="question">{current ? current.question : 'Your own settings.'}</p>
      <div className="device with-controls">
        <div className="stage">
          {last && <Face regions={last.regions} control={last.control ?? undefined} />}
        </div>
        <div className="side">
          <Readout session={session} />
          <dl className="outcome">
            <dt>True rate</dt><dd>{settings.alive ? `${settings.bpm} BPM` : 'No heartbeat'}</dd>
            <dt>Expected</dt><dd>{current ? current.expected : '–'}</dd>
            <dt>Observed</dt><dd>{bpm === null ? 'No reading' : settings.alive ? `${Math.abs(bpm - settings.bpm).toFixed(1)} BPM off` : 'A false reading'}</dd>
          </dl>
        </div>
        <div className="controls" role="group" aria-label="Variables">
          <label className="toggle">
            <input type="checkbox" checked={settings.alive} onChange={(e) => {
              setExperiment(null)
              setSettings({ ...settings, alive: e.target.checked })
            }} />
            Subject has a heartbeat
          </label>
          {SLIDERS.map((s) => (
            <label key={s.key}>
              <span>{s.label}<output>{s.show(settings[s.key] as number)}</output></span>
              <input type="range" min={s.min} max={s.max} step={s.step} value={settings[s.key] as number} onChange={(e) => {
                setExperiment(null)
                setSettings({ ...settings, [s.key]: Number(e.target.value) })
              }} />
            </label>
          ))}
        </div>
        <PulseStrip session={session} revision={rev} animate />
        <CheckRail session={session} />
      </div>
      <div className="under">
        <p>Simulated data. It shows how the instrument behaves, not how accurate it is on people.</p>
        <CheckTable session={session} />
      </div>
      <RecordStrip history={history} revision={rev} truthLabel={settings.alive ? 'True rate' : undefined} />
      <SignalPath session={session} revision={rev} animate />
    </>
  )
}
