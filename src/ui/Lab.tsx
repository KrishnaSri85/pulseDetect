import { useEffect, useRef, useState } from 'react'
import { Session } from '../dsp/session.ts'
import { SIM_DEFAULTS, Simulator, type SimSettings } from '../dsp/simulate.ts'
import type { Sample } from '../dsp/types.ts'
import { record, type Entry } from './bench.ts'
import { Face } from './Face.tsx'
import { Checks, Readout, RecordStrip, SignalPath } from './Panels.tsx'

const PRESETS: { name: string; text: string; set: Partial<SimSettings> }[] = [
  { name: 'Good conditions', text: 'A still subject in steady light. Everything should pass.', set: {} },
  { name: 'A photograph', text: 'The same colours with no heartbeat. The right answer is no answer.', set: { alive: false } },
  { name: 'Flashing screen', text: 'A photograph lit by a screen flashing at 96 BPM. A clear rhythm, but not a pulse. The background gives it away.', set: { alive: false, flicker: 0.01 } },
  { name: 'Restless subject', text: 'Head movement at the speed of a pulse, which changes the shading of the skin.', set: { motion: 0.03 } },
  { name: 'Dark skin', text: 'Less light returns from the skin while sensor noise stays the same. Camera pulse measurement is less reliable here, and that is a known fairness problem in the field.', set: { reflectance: 0.1, pulse: 0.002 } },
]

const SLIDERS: { key: keyof SimSettings; label: string; min: number; max: number; step: number; show: (v: number) => string }[] = [
  { key: 'bpm', label: 'True heart rate', min: 45, max: 180, step: 1, show: (v) => `${v} BPM` },
  { key: 'pulse', label: 'Pulse strength', min: 0.0005, max: 0.01, step: 0.0005, show: (v) => `${(v * 100).toFixed(2)}%` },
  { key: 'reflectance', label: 'Light returned by skin', min: 0, max: 1, step: 0.05, show: (v) => `${Math.round(v * 100)}%` },
  { key: 'motion', label: 'Head movement', min: 0, max: 0.05, step: 0.001, show: (v) => `${(v * 100).toFixed(1)}%` },
  { key: 'flicker', label: 'Flashing light', min: 0, max: 0.03, step: 0.001, show: (v) => `${(v * 100).toFixed(1)}%` },
  { key: 'flickerBpm', label: 'Flash rate', min: 45, max: 180, step: 1, show: (v) => `${v}/min` },
  { key: 'noise', label: 'Sensor noise', min: 0, max: 1, step: 0.02, show: (v) => v.toFixed(2) },
  { key: 'fps', label: 'Camera speed', min: 10, max: 60, step: 1, show: (v) => `${v} fps` },
]

/** Seconds simulated instantly after a change, so its effect shows at once. */
const PREROLL = 24

export function Lab() {
  const [settings, setSettings] = useState(SIM_DEFAULTS)
  const [preset, setPreset] = useState<number | null>(0)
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
  return (
    <>
      <div className="intro">
        <h1>Lab: a subject whose pulse you control</h1>
        <p>This data is simulated. It runs through exactly the same code as the camera, so you can see what the instrument does when you know the right answer.</p>
      </div>
      <div className="presets" role="group" aria-label="Scenarios">
        {PRESETS.map((p, i) => (
          <button key={p.name} aria-pressed={preset === i} onClick={() => {
            setPreset(i)
            setSettings({ ...SIM_DEFAULTS, ...p.set })
          }}>{p.name}</button>
        ))}
      </div>
      <p className="preset-text">{preset !== null ? PRESETS[preset].text : 'Your own settings.'}</p>
      <div className="bench">
        <div className="stage-wrap">
          <div className="stage sim">
            {last && <Face regions={last.regions} control={last.control ?? undefined} skin={last.regions[0]} />}
            <p className="stage-note">Simulated subject{settings.alive ? `, true rate ${settings.bpm} BPM` : ', no heartbeat'}</p>
          </div>
          <div className="sliders">
            <label className="toggle">
              <input type="checkbox" checked={settings.alive} onChange={(e) => {
                setPreset(null)
                setSettings({ ...settings, alive: e.target.checked })
              }} />
              Subject has a heartbeat
            </label>
            {SLIDERS.map((s) => (
              <label key={s.key}>
                <span>{s.label}<output>{s.show(settings[s.key] as number)}</output></span>
                <input type="range" min={s.min} max={s.max} step={s.step} value={settings[s.key] as number} onChange={(e) => {
                  setPreset(null)
                  setSettings({ ...settings, [s.key]: Number(e.target.value) })
                }} />
              </label>
            ))}
          </div>
        </div>
        <div className="side">
          <Readout session={session} />
          <Checks session={session} />
        </div>
      </div>
      <RecordStrip history={history} revision={rev} truthLabel={settings.alive ? 'True rate' : undefined} />
      <SignalPath session={session} revision={rev} animate />
    </>
  )
}
