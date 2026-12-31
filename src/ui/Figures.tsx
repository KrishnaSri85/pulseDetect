import { useMemo, type ReactNode } from 'react'
import { analyze, WINDOW, type Analysis } from '../dsp/analyze.ts'
import { SIM_DEFAULTS, Simulator, type SimSettings } from '../dsp/simulate.ts'
import type { Sample } from '../dsp/types.ts'
import { drawSpectrum } from './Panels.tsx'
import { AXIS, COLORS, note, Plot, timeAxis, trace, type Draw } from './Plot.tsx'

/** The figures run the app's own simulator and pipeline once. Nothing in them is drawn by hand. */
function simulate(set: Partial<SimSettings>): Analysis {
  const sim = new Simulator({ ...SIM_DEFAULTS, ...set }, 11)
  const samples: Sample[] = []
  while ((samples.at(-1)?.t ?? 0) < 16) samples.push(sim.next().sample)
  return analyze(samples)!
}

export function Fig({ n, caption, children }: { n: number; caption: ReactNode; children: ReactNode }) {
  return (
    <figure>
      {children}
      <figcaption><b>Figure {n}.</b> {caption}</figcaption>
    </figure>
  )
}

/** Relative change per channel, from the model in Wang et al. 2017, and what the two axes make of it. */
const CAUSES = [
  { name: 'More light', rgb: [0.55, 0.55, 0.55], result: 'X = 0, Y = 0', text: 'Cancels' },
  { name: 'More blood', rgb: [-0.33, -0.77, -0.53], result: 'X = −0.24, Y = −0.64', text: 'Remains' },
]

export function ChannelFigure() {
  return (
    <div className="causes">
      {CAUSES.map((c) => (
        <div key={c.name}>
          <h3>{c.name}</h3>
          <svg viewBox="0 0 240 132" role="img" aria-label={`${c.name}: red ${c.rgb[0]}, green ${c.rgb[1]}, blue ${c.rgb[2]}. ${c.result}`}>
            <path d="M0 66.5h240" stroke={COLORS.axis} />
            {c.rgb.map((v, i) => (
              <g key={i}>
                <rect x={i * 80 + 14} y={v > 0 ? 66 - v * 70 : 66} width="44" height={Math.abs(v) * 70} fill={v > 0 ? COLORS.quiet : COLORS.pulse} />
                <text x={i * 80 + 36} y={v > 0 ? 82 : 58} textAnchor="middle">{['Red', 'Green', 'Blue'][i]}</text>
              </g>
            ))}
          </svg>
          <p>{c.result}. <b>{c.text}.</b></p>
        </div>
      ))}
    </div>
  )
}

export function ExtractionFigure() {
  const a = useMemo(() => simulate({ motion: 0.008 }), [])
  const draw = (values: Float64Array, color: string): Draw => (ctx, w, h) => {
    const x = timeAxis(ctx, w, h, WINDOW, 1, w < 500 ? 4 : 2)
    const mid = (h - AXIS) / 2
    const mean = values.reduce((p, v) => p + v, 0) / values.length
    const range = values.reduce((p, v) => Math.max(p, Math.abs(v - mean)), 1e-9)
    trace(ctx, values, (i) => x((values.length - 1 - i) / 30), (v) => mid - ((v - mean) / range) * (mid - 6), color)
  }
  return (
    <div className="pair stacked">
      <h3>Green channel</h3>
      <Plot draw={draw(a.raw[1], COLORS.ink)} height={110} revision={0} label="Green channel of a simulated moving subject: an irregular line" />
      <h3>After POS</h3>
      <Plot draw={draw(a.pulse, COLORS.pulse)} height={110} revision={0} label="The same signal after POS: regular beats" />
    </div>
  )
}

export function PeakFigure() {
  const [alive, photo] = useMemo(() => [simulate({}), simulate({ alive: false })], [])
  const draw = (a: Analysis, color: string): Draw => (ctx, w, h) => {
    const x = drawSpectrum(ctx, w, h, [{ s: a.spectra.pos, color, width: 2 }])
    note(ctx, a.candidateBpm.toFixed(0), Math.max(12, x(a.candidateBpm)), 14, 'center', COLORS.ink)
  }
  const item = (name: string, a: Analysis, color: string) => (
    <div>
      <h3>{name}</h3>
      <Plot draw={draw(a, color)} height={170} revision={0} label={`${name}: highest peak at ${a.candidateBpm.toFixed(0)} BPM, ${a.snrDb.toFixed(1)} decibels`} />
      <p>Highest peak {a.candidateBpm.toFixed(0)} BPM, clarity {a.snrDb.toFixed(1)} dB</p>
    </div>
  )
  return (
    <div className="pair">
      {item('Living subject, 72 BPM', alive, COLORS.pulse)}
      {item('Photograph', photo, COLORS.quiet)}
    </div>
  )
}
