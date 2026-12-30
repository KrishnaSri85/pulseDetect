import type { ReactNode } from 'react'
import { MIN_WINDOW, WINDOW, type CheckId } from '../dsp/analyze.ts'
import type { Session } from '../dsp/session.ts'
import type { Spectrum } from '../dsp/spectrum.ts'
import type { Entry } from './bench.ts'
import { COLORS, paper, Plot, type Draw } from './Plot.tsx'

/** Most actionable first: this order decides which failure is explained in large type. */
const PRIORITY: CheckId[] = ['timing', 'exposure', 'motion', 'control', 'snr', 'regions', 'methods', 'stability']

export function Readout({ session, faceVisible = true }: { session: Session; faceVisible?: boolean }) {
  const { analysis, reading, samples } = session
  const released = reading?.bpm ?? null
  let state: string
  let detail: ReactNode
  if (!analysis || !reading) {
    const seconds = samples.length ? samples[samples.length - 1].t - samples[0].t : 0
    state = faceVisible ? 'Collecting' : 'No face'
    detail = faceVisible ? (
      <>
        Several heartbeats are needed first. Hold still and look at the screen.
        <progress max={MIN_WINDOW} value={Math.min(seconds, MIN_WINDOW)} aria-label="Signal collected" />
      </>
    ) : 'Face the camera, with your forehead and cheeks visible.'
  } else if (released !== null) {
    state = 'Released'
    detail = `All release checks pass. The sources behind this number agree to within ${Math.max(1, Math.ceil(reading.spreadBpm))} BPM.`
  } else {
    const failed = PRIORITY.map((id) => analysis.checks.find((c) => c.id === id)!).find((c) => c.pass === false)
    state = failed ? 'Withheld' : 'Settling'
    detail = failed ? failed.advice : 'The checks pass. Waiting to see that the estimate holds for four seconds.'
  }
  return (
    <section className={`readout ${released !== null ? 'is-released' : ''}`} aria-label="Pulse estimate">
      <p className="state" role="status">{state}</p>
      <p className="number">
        {released !== null ? Math.round(released) : <span aria-label="No reading">– –</span>}
        <small>BPM{released !== null && ', estimated'}</small>
      </p>
      <p className="detail">{detail}</p>
    </section>
  )
}

export function Checks({ session }: { session: Session }) {
  const checks = session.analysis?.checks
  return (
    <section className="checks" aria-label="Release checks">
      <h2>Release checks</h2>
      {checks ? (
        <ul>
          {checks.map((c) => (
            <li key={c.id} className={c.pass === null ? 'na' : c.pass ? 'ok' : 'bad'}>
              <span className="mark" role="img" aria-label={c.pass === null ? 'Not available' : c.pass ? 'Pass' : 'Fail'}>
                {c.pass === null ? '–' : c.pass ? '✓' : '✕'}
              </span>
              <span className="name">{c.label}</span>
              <span className="value">{c.value}</span>
              <span className="limit">{c.limit}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">Nine checks run twice a second once {MIN_WINDOW} seconds of signal exist. A number appears only if none of them fails.</p>
      )}
    </section>
  )
}

function Row({ title, text, children }: { title: string; text: ReactNode; children: ReactNode }) {
  return (
    <section className="row">
      <div className="row-text">
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
      <div className="row-body">{children}</div>
    </section>
  )
}

function trace(ctx: CanvasRenderingContext2D, x: ArrayLike<number>, toX: (i: number) => number, toY: (v: number) => number, color: string): void {
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.lineJoin = 'round'
  ctx.beginPath()
  for (let i = 0; i < x.length; i++) ctx.lineTo(toX(i), toY(x[i]))
  ctx.stroke()
}

export function SignalPath({ session, revision, animate }: { session: Session; revision: number; animate: boolean }) {
  const { analysis } = session
  // Between analyses the paper keeps moving with the newest frame.
  const lag = () => (analysis ? (session.samples.at(-1)?.t ?? analysis.t) - analysis.t : 0)
  const timeAxis = (w: number, n: number) => (i: number) => w - ((n - 1 - i) / 30 + lag()) * (w / WINDOW)

  const drawRaw: Draw = (ctx, w, h) => {
    paper(ctx, w, h, w / WINDOW, ((session.samples.at(-1)?.t ?? 0) * w) / WINDOW)
    if (!analysis) return
    const lanes = analysis.raw.map((c) => {
      const m = c.reduce((a, b) => a + b, 0) / c.length || 1
      return c.map((v) => v / m - 1)
    })
    const range = Math.max(0.0005, ...lanes.map((l) => l.reduce((a, v) => Math.max(a, Math.abs(v)), 0)))
    lanes.forEach((lane, i) => {
      const mid = (h * (i + 0.5)) / 3
      trace(ctx, lane, timeAxis(w, lane.length), (v) => mid - (v / range) * (h / 6 - 5), [COLORS.pen, COLORS.green, COLORS.blue][i])
      tag(ctx, ['Red', 'Green', 'Blue'][i], 8, mid - h / 6 + 16)
    })
    tag(ctx, `each lane ±${(range * 100).toFixed(2)}%`, w - 8, h - 8, 'right')
  }

  const drawPulse: Draw = (ctx, w, h) => {
    paper(ctx, w, h, w / WINDOW, ((session.samples.at(-1)?.t ?? 0) * w) / WINDOW)
    if (!analysis) return
    const range = analysis.pulse.reduce((a, v) => Math.max(a, Math.abs(v)), 1e-9)
    trace(ctx, analysis.pulse, timeAxis(w, analysis.pulse.length), (v) => h / 2 - (v / range) * (h / 2 - 12), COLORS.ink)
    tag(ctx, `last ${WINDOW} s`, w - 8, h - 8, 'right')
  }

  const drawSpectrum: Draw = (ctx, w, h) => {
    const base = h - 22
    const x = (bpm: number) => ((bpm - 42) / 168) * w
    ctx.lineWidth = 1
    for (let b = 60; b <= 200; b += 20) {
      ctx.strokeStyle = COLORS.gridStrong
      ctx.beginPath()
      ctx.moveTo(x(b), 0)
      ctx.lineTo(x(b), base)
      ctx.stroke()
      ctx.fillStyle = COLORS.muted
      ctx.textAlign = 'center'
      ctx.fillText(String(b), x(b), h - 6)
    }
    if (!analysis) return
    const line = (s: Spectrum, scale: number, color: string, dash: number[] = []) => {
      ctx.setLineDash(dash)
      trace(ctx, s.power, (i) => x(s.bpm[i]), (v) => base - Math.min(1, v / scale) * (base - 24), color)
      ctx.setLineDash([])
    }
    const max = (s: Spectrum) => s.power.reduce((a, b) => Math.max(a, b), 1e-30)
    const { pos, chrom, green } = analysis.spectra
    ctx.fillStyle = '#c8102e1f'
    ctx.beginPath()
    ctx.moveTo(0, base)
    pos.power.forEach((v, i) => ctx.lineTo(x(pos.bpm[i]), base - (v / max(pos)) * (base - 24)))
    ctx.lineTo(w, base)
    ctx.fill()
    line(green, max(green), COLORS.green, [2, 4])
    line(chrom, max(chrom), COLORS.blue, [8, 4])
    line(pos, max(pos), COLORS.pen)
    const px = x(analysis.candidateBpm)
    tag(ctx, `${analysis.candidateBpm.toFixed(0)}`, px, 16, 'center')
  }

  const spectrumTip = (f: number) => {
    if (!analysis) return null
    const { pos, chrom, green } = analysis.spectra
    const i = Math.min(pos.bpm.length - 1, Math.max(0, Math.round(f * (pos.bpm.length - 1))))
    const share = (s: Spectrum) => `${Math.round((100 * s.power[i]) / Math.max(...s.power))}%`
    return `${pos.bpm[i].toFixed(0)} BPM: POS ${share(pos)}, CHROM ${share(chrom)}, green ${share(green)} of own peak`
  }

  return (
    <>
      <Row title="Skin colour" text="The average red, green and blue of your forehead, as a percentage change. A heartbeat is usually well under 1%, often too small to see here.">
        <Plot draw={drawRaw} height={168} revision={revision} animate={animate} label="Red, green and blue traces of the forehead over the last 12 seconds" />
      </Row>
      <Row title="Pulse" text="POS combines the three colours so that brightness changes cancel and the colour of blood remains. Upwards means more blood in the skin.">
        <Plot draw={drawPulse} height={140} revision={revision} animate={animate} label="Extracted pulse waveform over the last 12 seconds" />
      </Row>
      <Row title="Rhythm" text="How strongly each rate is present. A real pulse makes one clear peak, and three extraction methods should put it in the same place.">
        <Plot draw={drawSpectrum} height={190} revision={revision} tooltip={spectrumTip}
          label={analysis ? `Spectrum from 42 to 210 BPM. Highest peak at ${analysis.candidateBpm.toFixed(0)} BPM.` : 'Spectrum, no data yet'} />
        <ul className="legend">
          <li><i style={{ borderTop: `2px solid ${COLORS.pen}` }} />POS</li>
          <li><i style={{ borderTop: `2px dashed ${COLORS.blue}` }} />CHROM</li>
          <li><i style={{ borderTop: `2px dotted ${COLORS.green}` }} />Green only</li>
          <li className="axis">beats per minute, each scaled to its own peak</li>
        </ul>
        {analysis && (
          <div className="scroll">
            <table>
              <thead><tr><th>Region</th><th>Its own estimate</th><th>Signal to noise</th><th>Weight</th></tr></thead>
              <tbody>
                {analysis.regions.map((r) => (
                  <tr key={r.name}><td>{r.name}</td><td>{r.bpm.toFixed(0)} BPM</td><td>{r.snrDb.toFixed(1)} dB</td><td>{(r.weight * 100).toFixed(0)}%</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Row>
    </>
  )
}

function tag(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, align: CanvasTextAlign = 'left'): void {
  ctx.textAlign = align
  ctx.lineWidth = 4
  ctx.strokeStyle = '#fff'
  ctx.strokeText(text, x, y)
  ctx.fillStyle = COLORS.ink
  ctx.fillText(text, x, y)
}

const SPAN = 60

export function RecordStrip({ history, revision, truthLabel }: { history: Entry[]; revision: number; truthLabel?: string }) {
  const end = history.at(-1)?.t ?? 0
  const visible = history.filter((e) => e.t >= end - SPAN)
  const draw: Draw = (ctx, w, h) => {
    const x = (t: number) => w - ((end - t) / SPAN) * w
    const y = (bpm: number) => h - ((bpm - 30) / 180) * h
    ctx.textAlign = 'left'
    for (let b = 60; b <= 180; b += 30) {
      ctx.strokeStyle = COLORS.gridStrong
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(0, y(b))
      ctx.lineTo(w, y(b))
      ctx.stroke()
      ctx.fillStyle = COLORS.muted
      ctx.fillText(String(b), 6, y(b) - 4)
    }
    // Withheld time is drawn, not left blank: refusing is a result.
    ctx.save()
    ctx.beginPath()
    for (const e of visible) if (e.bpm === null) ctx.rect(x(e.t - 0.5), 0, w / SPAN / 2 + 1, h)
    ctx.clip()
    ctx.strokeStyle = '#14202e2e'
    ctx.beginPath()
    for (let i = -h; i < w; i += 8) {
      ctx.moveTo(i, h)
      ctx.lineTo(i + h, 0)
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
    line((e) => e.truth, COLORS.ink, 2, [2, 4])
    line((e) => e.v1, COLORS.blue, 2, [8, 4])
    line((e) => e.bpm, COLORS.pen, 3)
  }
  const tip = (f: number) => {
    const t = end - SPAN * (1 - f)
    const e = visible.reduce<Entry | null>((a, b) => (!a || Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a), null)
    if (!e || Math.abs(e.t - t) > 1) return null
    return `${(end - e.t).toFixed(0)} s ago: ${e.bpm === null ? 'withheld' : `${e.bpm.toFixed(0)} BPM`}, v1 ${e.v1 === null ? 'starting' : `${e.v1} BPM`}`
  }
  const withheld = visible.filter((e) => e.bpm === null).length
  return (
    <Row title="Record" text="The last minute. Hatching marks time when the reading was withheld. The dashed line is the original pulseDetect algorithm running on the same frames: it has no way to say “I don’t know”.">
      <Plot draw={draw} height={210} revision={revision} tooltip={tip}
        label={visible.length ? `Released readings over the last minute. Withheld ${Math.round((100 * withheld) / visible.length)}% of the time.` : 'Record, no data yet'} />
      <ul className="legend">
        <li><i style={{ borderTop: `3px solid ${COLORS.pen}` }} />Released reading</li>
        <li><i style={{ borderTop: `2px dashed ${COLORS.blue}` }} />Original v1</li>
        {truthLabel && <li><i style={{ borderTop: `2px dotted ${COLORS.ink}` }} />{truthLabel}</li>}
        <li><i className="hatch" />Withheld</li>
      </ul>
    </Row>
  )
}
