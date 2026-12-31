import type { CSSProperties, ReactNode } from 'react'
import { MIN_WINDOW, WINDOW, type CheckId } from '../dsp/analyze.ts'
import type { Channels } from '../dsp/extract.ts'
import type { Session } from '../dsp/session.ts'
import type { Spectrum } from '../dsp/spectrum.ts'
import type { Entry } from './bench.ts'
import { AXIS, baseline, COLORS, note, Plot, timeAxis, trace, type Draw } from './Plot.tsx'

/** Most actionable first: this order decides which failure is explained beside the camera. */
const PRIORITY: CheckId[] = ['timing', 'exposure', 'motion', 'control', 'snr', 'regions', 'methods', 'stability']

/** One word each, in the order the checks run. The full wording is in the table below the panel. */
const SHORT: Record<CheckId, string> = {
  window: 'Length', timing: 'Timing', exposure: 'Exposure', motion: 'Stillness', snr: 'Clarity',
  regions: 'Regions', methods: 'Methods', control: 'Background', stability: 'Steadiness',
}
const CHECK_IDS = Object.keys(SHORT) as CheckId[]

type State = 'no-face' | 'collecting' | 'settling' | 'withheld' | 'released'

function describe(session: Session, faceVisible: boolean): { state: State; title: string; detail: string; filled: number } {
  const { analysis, reading, samples } = session
  if (!analysis || !reading) {
    if (!faceVisible) return { state: 'no-face', title: 'No face in view', detail: 'Face the camera, forehead and cheeks uncovered.', filled: 0 }
    const seconds = samples.length ? Math.min(MIN_WINDOW, samples[samples.length - 1].t - samples[0].t) : 0
    return { state: 'collecting', title: 'Collecting signal', detail: `Keep still. ${Math.floor(seconds)} of ${MIN_WINDOW} seconds.`, filled: seconds / MIN_WINDOW }
  }
  if (reading.bpm !== null) {
    return { state: 'released', title: 'Pulse, estimated', detail: `Skin regions and methods agree within ${Math.max(1, Math.ceil(reading.spreadBpm))}\u00a0BPM.`, filled: 1 }
  }
  const failed = PRIORITY.map((id) => analysis.checks.find((c) => c.id === id)!).find((c) => c.pass === false)
  return failed
    ? { state: 'withheld', title: 'No reliable pulse yet', detail: failed.advice, filled: 1 }
    : { state: 'settling', title: 'Checking signal quality', detail: 'Keep still for a few more seconds.', filled: 1 }
}

export function Readout({ session, faceVisible = true }: { session: Session; faceVisible?: boolean }) {
  const { state, title, detail, filled } = describe(session, faceVisible)
  const bpm = session.reading?.bpm ?? null
  return (
    <section className="readout" data-state={state} aria-label="Pulse estimate">
      <div role="status"><h2>{title}</h2></div>
      <Figure bpm={bpm} state={state} filled={filled} />
      <p>{detail}</p>
    </section>
  )
}

/**
 * The number, or two empty digits of the same size. They fill while signal is collected and
 * are hatched while a reading is withheld, as withheld time is on the history chart.
 */
export function Figure({ bpm, state, filled }: { bpm: number | null; state: State | 'off'; filled: number }) {
  return (
    <p className="figure">
      {bpm !== null ? Math.round(bpm) : (
        <span className={`digits ${state}`} role="img" aria-label="No reading">
          {[0, 1].map((i) => <i key={i} style={{ '--fill': Math.min(1, Math.max(0, filled * 2 - i)) } as CSSProperties} />)}
        </span>
      )}
      <small>BPM</small>
    </p>
  )
}

/**
 * The pulse trace inside the instrument. Until there is enough signal to extract a pulse it
 * shows the raw green channel, so that the wait shows real data.
 */
export function PulseStrip({ session, revision, animate }: { session: Session; revision: number; animate: boolean }) {
  const { analysis, reading } = session
  const trusted = reading?.bpm != null
  const caption = analysis ? (trusted ? 'Pulse' : 'Pulse, not reliable') : 'Raw green, forehead'
  const draw: Draw = (ctx, w, h) => {
    const x = timeAxis(ctx, w, h, WINDOW, 1, w < 500 ? 4 : 2)
    const mid = (h - AXIS) / 2
    const { samples } = session
    if (samples.length < 2) return
    const now = samples[samples.length - 1].t
    if (analysis) {
      const { pulse } = analysis
      const range = pulse.reduce((a, v) => Math.max(a, Math.abs(v)), 1e-9)
      const lag = now - analysis.t // the trace keeps moving between two analyses
      trace(ctx, pulse, (i) => x((pulse.length - 1 - i) / 30 + lag), (v) => mid - (v / range) * (mid - 8), trusted ? COLORS.pulse : COLORS.quiet, 2)
    } else {
      const green = samples.map((s) => s.regions[0][1])
      const mean = green.reduce((a, b) => a + b, 0) / green.length
      const range = green.reduce((a, v) => Math.max(a, Math.abs(v - mean)), 0.2)
      trace(ctx, green, (i) => x(now - samples[i].t), (v) => mid - ((v - mean) / range) * (mid - 8), COLORS.quiet, 1.5)
    }
  }
  const empty = session.samples.length < 2
  return (
    <div className="strip">
      <h2>{empty ? 'Pulse' : caption}</h2>
      <p>{empty ? 'No signal' : analysis ? 'Up is more blood in the skin. Height is relative.' : 'Height is relative.'}</p>
      <Plot draw={draw} height={136} revision={revision} animate={animate} label={empty ? 'Pulse trace, no signal' : `${caption}, last ${WINDOW} seconds`} />
    </div>
  )
}

function Mark({ pass }: { pass: boolean | null | undefined }) {
  const [label, d] = pass === undefined ? ['Not run', ''] : pass === null ? ['Not available', 'M2 6h8'] : pass ? ['Pass', 'M2 6.5l2.7 2.7L10 3.5'] : ['Fail', 'M2.5 2.5l7 7m0-7l-7 7']
  return (
    <svg className="mark" viewBox="0 0 12 12" role="img" aria-label={label}>
      {d ? <path d={d} /> : <rect x="2.5" y="2.5" width="7" height="7" />}
    </svg>
  )
}

/** Nine indicators. Quiet when they pass, marked when they fail. */
export function CheckRail({ session }: { session: Session }) {
  const checks = session.analysis?.checks
  return (
    <ul className="rail" aria-label="Signal checks">
      {CHECK_IDS.map((id) => {
        const c = checks?.find((x) => x.id === id)
        return (
          <li key={id} data-check={id} className={!c ? 'off' : c.pass === false ? 'fail' : c.pass ? 'pass' : 'na'}>
            <span><Mark pass={c?.pass} />{SHORT[id]}</span>
            <small>{c ? c.value : ' '}</small>
          </li>
        )
      })}
    </ul>
  )
}

export function CheckTable({ session }: { session: Session }) {
  const checks = session.analysis?.checks
  return (
    <details className="check-table">
      <summary>What each check requires</summary>
      <p>Twice a second, all nine are tested. The number appears only if none fails.</p>
      {checks ? (
        <div className="scroll">
          <table>
            <thead><tr><th>Check</th><th>Meaning</th><th>Now</th><th>Limit</th></tr></thead>
            <tbody>
              {checks.map((c) => <tr key={c.id}><td>{SHORT[c.id]}</td><td>{c.label}</td><td>{c.value}</td><td>{c.limit}</td></tr>)}
            </tbody>
          </table>
        </div>
      ) : <p>Values appear after {MIN_WINDOW} seconds of signal.</p>}
    </details>
  )
}

function Row({ title, text, step, children }: { title: string; text: ReactNode; step: number; children: ReactNode }) {
  return (
    <section className="row">
      <div className="row-text">
        <h2>{title}</h2>
        <p>{text}</p>
        <a href={`#/method/${step}`}>How it works, step {step}</a>
      </div>
      <div className="row-body">{children}</div>
    </section>
  )
}

/** Line sample for a legend, drawn with the same dash as the chart. */
function Key({ color, dash, children }: { color: string; dash?: string; children: ReactNode }) {
  return (
    <li>
      <svg viewBox="0 0 28 4" aria-hidden="true"><path d="M0 2h28" stroke={color} strokeWidth="2" strokeDasharray={dash} /></svg>
      {children}
    </li>
  )
}

const DASH = { chrom: [9, 4], green: [2, 3], v1: [9, 4], truth: [2, 3] }

export function drawSpectrum(ctx: CanvasRenderingContext2D, w: number, h: number, lines: { s: Spectrum; color: string; dash?: number[]; width?: number }[]): (bpm: number) => number {
  const base = h - AXIS
  const x = (bpm: number) => ((bpm - 42) / 168) * w
  for (let b = w < 420 ? 80 : 60; b <= 200; b += w < 420 ? 40 : 20) {
    ctx.strokeStyle = COLORS.grid
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(Math.round(x(b)) + 0.5, 0)
    ctx.lineTo(Math.round(x(b)) + 0.5, base)
    ctx.stroke()
    ctx.fillStyle = COLORS.muted
    ctx.textAlign = 'center'
    ctx.fillText(String(b), x(b), h - 4)
  }
  ctx.textAlign = 'left'
  ctx.fillText('BPM', 0, h - 4)
  baseline(ctx, w, base)
  for (const { s, color, dash, width } of lines) {
    const max = s.power.reduce((a, b) => Math.max(a, b), 1e-30)
    trace(ctx, s.power, (i) => x(s.bpm[i]), (v) => base - (v / max) * (base - 22), color, width, dash)
  }
  return x
}

/** Largest relative change in any channel: the shared vertical scale of the three lanes. */
function spread(raw: Channels): number {
  return Math.max(0.0005, ...raw.map((c) => {
    const m = c.reduce((a, b) => a + b, 0) / c.length || 1
    return c.reduce((a, v) => Math.max(a, Math.abs(v / m - 1)), 0)
  }))
}

export function SignalPath({ session, revision, animate }: { session: Session; revision: number; animate: boolean }) {
  const { analysis } = session
  const color = session.reading?.bpm != null ? COLORS.pulse : COLORS.quiet

  const drawRaw: Draw = (ctx, w, h) => {
    const x = timeAxis(ctx, w, h, WINDOW, 1, w < 500 ? 4 : 2)
    if (!analysis) return note(ctx, `Starts after ${MIN_WINDOW} seconds of signal`, 0, 16)
    const lag = (session.samples.at(-1)?.t ?? analysis.t) - analysis.t
    const lanes = analysis.raw.map((c) => {
      const m = c.reduce((a, b) => a + b, 0) / c.length || 1
      return c.map((v) => v / m - 1)
    })
    const range = spread(analysis.raw)
    const lane = (h - AXIS) / 3
    lanes.forEach((values, i) => {
      const mid = lane * (i + 0.5)
      trace(ctx, values, (k) => x((values.length - 1 - k) / 30 + lag), (v) => mid - (v / range) * (lane / 2 - 4), COLORS.ink, 1.25)
      note(ctx, ['Red', 'Green', 'Blue'][i], 0, lane * i + 14, 'left', COLORS.ink)
      if (i) baseline(ctx, w, Math.round(lane * i))
    })
  }

  const drawRhythm: Draw = (ctx, w, h) => {
    if (!analysis) {
      drawSpectrum(ctx, w, h, [])
      return note(ctx, `Starts after ${MIN_WINDOW} seconds of signal`, 0, 16)
    }
    const { pos, chrom, green } = analysis.spectra
    const x = drawSpectrum(ctx, w, h, [
      { s: green, color: COLORS.quiet, dash: DASH.green },
      { s: chrom, color: COLORS.ink, dash: DASH.chrom, width: 1.25 },
      { s: pos, color, width: 2.25 },
    ])
    note(ctx, analysis.candidateBpm.toFixed(0), x(analysis.candidateBpm), 14, 'center', COLORS.ink)
  }

  const spectrumTip = (f: number) => {
    if (!analysis) return null
    const { pos, chrom, green } = analysis.spectra
    const i = Math.min(pos.bpm.length - 1, Math.max(0, Math.round(f * (pos.bpm.length - 1))))
    const share = (s: Spectrum) => `${Math.round((100 * s.power[i]) / Math.max(...s.power))}%`
    return `${pos.bpm[i].toFixed(0)} BPM. Share of own peak: POS ${share(pos)}, CHROM ${share(chrom)}, green ${share(green)}`
  }

  return (
    <>
      <Row step={4} title="Rhythm" text="How strongly each rate is present in the last 12 seconds. A real pulse makes one clear peak, in the same place for all three methods.">
        <Plot draw={drawRhythm} height={200} revision={revision} tooltip={spectrumTip}
          label={analysis ? `Spectrum from 42 to 210 BPM. Highest peak at ${analysis.candidateBpm.toFixed(0)} BPM.` : 'Spectrum, no data yet'} />
        <ul className="legend">
          <Key color={color}>POS</Key>
          <Key color={COLORS.ink} dash="9 4">CHROM</Key>
          <Key color={COLORS.quiet} dash="2 3">Green only</Key>
          <li className="axis">Each line is scaled to its own peak.</li>
        </ul>
        {analysis && (
          <details>
            <summary>Estimates by skin region</summary>
            <div className="scroll">
              <table>
                <thead><tr><th>Region</th><th>Estimate</th><th>Signal to noise</th><th>Weight</th></tr></thead>
                <tbody>
                  {analysis.regions.map((r) => (
                    <tr key={r.name}><td>{r.name}</td><td>{r.bpm.toFixed(0)} BPM</td><td>{r.snrDb.toFixed(1)} dB</td><td>{(r.weight * 100).toFixed(0)}%</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </Row>
      <Row step={2} title="Skin colour" text="The forehead’s average red, green and blue, before any processing. The pulse is in here, usually too small to see.">
        <Plot draw={drawRaw} height={196} revision={revision} animate={animate} label="Red, green and blue of the forehead over the last 12 seconds" />
        {analysis && <ul className="legend"><li className="axis">Each lane spans ±{(spread(analysis.raw) * 100).toFixed(1)}% around its mean.</li></ul>}
      </Row>
    </>
  )
}

const SPAN = 60

export function RecordStrip({ history, revision, truthLabel }: { history: Entry[]; revision: number; truthLabel?: string }) {
  const end = history.at(-1)?.t ?? 0
  const visible = history.filter((e) => e.t >= end - SPAN)
  const draw: Draw = (ctx, w, h) => {
    const base = h - AXIS
    const ago = timeAxis(ctx, w, h, SPAN, 10, w < 500 ? 20 : 10)
    const x = (t: number) => ago(end - t)
    const y = (bpm: number) => base - ((bpm - 30) / 175) * base
    const levels = [60, 100, 140, 180]
    ctx.strokeStyle = COLORS.grid
    ctx.beginPath()
    for (const b of levels) {
      ctx.moveTo(0, Math.round(y(b)) + 0.5)
      ctx.lineTo(w, Math.round(y(b)) + 0.5)
    }
    ctx.stroke()
    // Withheld time is drawn, not left blank: refusing is a result.
    ctx.save()
    ctx.beginPath()
    for (const e of visible) if (e.bpm === null) ctx.rect(x(e.t - 0.5), 0, w / SPAN / 2 + 1, base)
    ctx.clip()
    ctx.strokeStyle = '#19191748'
    ctx.beginPath()
    for (let i = -h; i < w; i += 7) {
      ctx.moveTo(i, base)
      ctx.lineTo(i + base, 0)
    }
    ctx.stroke()
    ctx.restore()
    const line = (get: (e: Entry) => number | null, color: string, width: number, dash: number[] = []) => {
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.setLineDash(dash)
      ctx.beginPath()
      let open = false
      for (const e of visible) {
        const v = get(e)
        if (v === null) open = false
        else {
          if (open) ctx.lineTo(x(e.t), y(Math.max(32, v)))
          else ctx.moveTo(x(e.t), y(Math.max(32, v)))
          open = true
        }
      }
      ctx.stroke()
      ctx.setLineDash([])
    }
    line((e) => e.v1, COLORS.quiet, 1.5, DASH.v1)
    line((e) => e.bpm, COLORS.pulse, 2.5)
    line((e) => e.truth, COLORS.ink, 1.5, DASH.truth)
    for (const b of levels) note(ctx, b === 180 ? '180 BPM' : String(b), 0, y(b) + 4)
  }
  const tip = (f: number) => {
    const t = end - SPAN * (1 - f)
    const e = visible.reduce<Entry | null>((a, b) => (!a || Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a), null)
    if (!e || Math.abs(e.t - t) > 1) return null
    return `${(end - e.t).toFixed(0)} s ago: ${e.bpm === null ? 'withheld' : `${e.bpm.toFixed(0)} BPM`}. First version: ${e.v1 === null ? 'starting' : `${e.v1} BPM`}`
  }
  const withheld = visible.filter((e) => e.bpm === null).length
  return (
    <Row step={5} title="Last minute" text="Hatching marks time when the number was withheld. The dashed line is this project’s first version, given the same frames. It always answers.">
      <Plot draw={draw} height={210} revision={revision} tooltip={tip}
        label={visible.length ? `Readings over the last minute. Withheld ${Math.round((100 * withheld) / visible.length)}% of the time.` : 'Last minute, no data yet'} />
      <ul className="legend">
        <Key color={COLORS.pulse}>Reading</Key>
        <li><i className="hatch" />Withheld</li>
        {truthLabel && <Key color={COLORS.ink} dash="2 3">{truthLabel}</Key>}
        <Key color={COLORS.quiet} dash="9 4">First version</Key>
      </ul>
    </Row>
  )
}
