import { useEffect, useRef, useState } from 'react'
import { explainError, LiveSource, type Overlay } from '../capture/live.ts'
import { GRID } from '../dsp/pulsemap.ts'
import { Session } from '../dsp/session.ts'
import type { Sample } from '../dsp/types.ts'
import { download, record, type Entry } from './bench.ts'
import { Face } from './Face.tsx'
import { Checks, Readout, RecordStrip, SignalPath } from './Panels.tsx'
import { Reference } from './Reference.tsx'

type Phase = 'idle' | 'starting' | 'running' | 'ended'
/** About ten minutes at 30 fps. */
const TRACE_LIMIT = 18000

const emptySession = new Session()

export function Instrument() {
  const video = useRef<HTMLVideoElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const source = useRef<LiveSource | null>(null)
  const history = useRef<Entry[]>([])
  const trace = useRef<Sample[]>([])
  const showMap = useRef(true)
  const [phase, setPhase] = useState<Phase>('idle')
  const [mirrored, setMirrored] = useState(true)
  const [mapOn, setMapOn] = useState(true)
  const [faceVisible, setFaceVisible] = useState(false)
  const [problem, setProblem] = useState<{ title: string; detail: string } | null>(null)
  const [revision, setRevision] = useState(0)

  useEffect(() => () => source.current?.stop(), [])

  async function start(input?: File) {
    source.current?.stop()
    history.current = []
    trace.current = []
    setProblem(null)
    setFaceVisible(false)
    setMirrored(!input)
    setPhase('starting')
    let lastTick = 0
    const live = new LiveSource(video.current!, {
      onFrame(o) {
        drawOverlay(overlay.current, o, showMap.current)
        setFaceVisible(o !== null)
        const newest = live.session.samples.at(-1)
        if (o && newest && newest !== trace.current.at(-1) && trace.current.length < TRACE_LIMIT) trace.current.push(newest)
        // Refresh progress while the first window fills. Analyses trigger their own renders.
        if (!live.session.analysis && performance.now() - lastTick > 250) {
          lastTick = performance.now()
          setRevision((r) => r + 1)
        }
      },
      onReading() {
        record(history.current, live.session)
        setRevision((r) => r + 1)
      },
      onEnded: () => setPhase('ended'),
      onError: fail,
    })
    source.current = live
    try {
      await (input ? live.startFile(input) : live.startCamera())
      if (source.current === live) setPhase('running')
    } catch (e) {
      if (source.current === live) fail(e)
    }
  }

  function fail(e: unknown) {
    source.current?.stop()
    source.current = null
    setProblem(explainError(e))
    setPhase('idle')
  }

  function stop() {
    source.current?.stop()
    source.current = null
    drawOverlay(overlay.current, null, false)
    setPhase('idle')
  }

  function saveTrace() {
    const names = ['forehead', 'left_cheek', 'right_cheek', 'background'].flatMap((n) => ['r', 'g', 'b'].map((c) => `${n}_${c}`))
    download('pulsedetect-signal.csv', [
      ['t', ...names, 'face_x', 'face_y', 'clipped'],
      ...trace.current.map((s) => [s.t, ...s.regions.flat(), ...(s.control ?? [null, null, null]), s.face.x, s.face.y, s.clipped]),
    ])
  }

  const session = source.current?.session ?? emptySession
  const active = phase === 'running' || phase === 'ended'

  return (
    <>
      {phase === 'idle' && (
        <div className="intro">
          <h1>Your face changes colour with every heartbeat.</h1>
          <p>
            pulseDetect measures that change through an ordinary camera and shows each step.
            When the evidence is weak, it shows no number.
          </p>
        </div>
      )}
      <div className="bench">
        <div className="stage-wrap">
          <div className={`stage ${mirrored ? 'mirrored' : ''} ${active ? 'on' : ''}`}>
            <video ref={video} playsInline muted aria-label="Input video" />
            <canvas ref={overlay} aria-hidden="true" />
            {!active && <Face />}
            {phase === 'starting' && <p className="stage-note" role="status">Starting. Allow the camera if asked. The first visit also downloads the face model.</p>}
          </div>
          {problem && (
            <div className="problem" role="alert">
              <strong>{problem.title}</strong>
              <p>{problem.detail}</p>
            </div>
          )}
          <div className="actions">
            {phase === 'idle' ? (
              <>
                <button className="primary" onClick={() => start()}>Start camera</button>
                <button onClick={() => file.current!.click()}>Open a video file</button>
                <a className="button" href="#/lab">Try it without a camera</a>
              </>
            ) : (
              <>
                <button className="primary" onClick={stop}>{phase === 'ended' ? 'Close' : 'Stop'}</button>
                <label className="toggle">
                  <input type="checkbox" checked={mapOn} onChange={(e) => {
                    showMap.current = e.target.checked
                    setMapOn(e.target.checked)
                  }} />
                  Pulse map
                </label>
                {session.analysis && <button onClick={saveTrace}>Save signal (CSV, no video)</button>}
              </>
            )}
            <input ref={file} type="file" accept="video/*" hidden onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void start(f)
            }} />
          </div>
          <p className="fine">
            {active && source.current ? (
              <>Red outlines are measured skin; blue boxes are the background control. Shading shows where the face brightens and darkens with the pulse. Measuring takes {source.current.frameMs.toFixed(0)} ms per frame; face tracking takes {source.current.trackMs.toFixed(0)} ms in the background.</>
            ) : (
              <>Video is processed in this tab. It is never uploaded or stored.</>
            )}
          </p>
        </div>
        <div className="side">
          {active ? <Readout session={session} faceVisible={faceVisible} /> : (
            <section className="tips">
              <h2>For a usable signal</h2>
              <ul>
                <li>Face a window or a soft, steady lamp.</li>
                <li>Sit close, with some wall visible on both sides.</li>
                <li>Rest your head and stay quiet for about 15 seconds.</li>
              </ul>
              <h2>Then try to fool it</h2>
              <ul>
                <li>Point the camera at a photo of a face.</li>
                <li>Play a flashing video near your face.</li>
                <li>Cover your forehead, or nod to a beat.</li>
              </ul>
            </section>
          )}
          <Checks session={session} />
        </div>
      </div>
      {active && (
        <>
          <RecordStrip history={history.current} revision={revision} />
          <SignalPath session={session} revision={revision} animate={phase === 'running'} />
          <Reference reading={session.reading} />
        </>
      )}
    </>
  )
}

function drawOverlay(canvas: HTMLCanvasElement | null, o: Overlay | null, showMap: boolean): void {
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) return
  if (!o) return ctx.clearRect(0, 0, canvas.width, canvas.height)
  if (canvas.width !== o.width || canvas.height !== o.height) {
    canvas.width = o.width
    canvas.height = o.height
  }
  ctx.clearRect(0, 0, o.width, o.height)
  if (showMap && o.map) {
    const { face, map } = o
    const top = [...map].sort((a, b) => a - b)[Math.floor(map.length * 0.95)]
    if (top > 0) {
      ctx.save()
      ctx.beginPath()
      ctx.ellipse(face.x + face.w / 2, face.y + face.h / 2, face.w / 2, face.h / 2, 0, 0, 2 * Math.PI)
      ctx.clip()
      const cw = face.w / GRID.cols
      const ch = face.h / GRID.rows
      map.forEach((v, i) => {
        ctx.fillStyle = `rgb(255 40 70 / ${Math.min(1, Math.max(0, v / top)) * 0.6})`
        ctx.fillRect(face.x + (i % GRID.cols) * cw, face.y + Math.floor(i / GRID.cols) * ch, cw - 1, ch - 1)
      })
      ctx.restore()
    }
  }
  ctx.lineWidth = 2
  ctx.strokeStyle = '#ff7485'
  for (const p of o.polygons) {
    ctx.beginPath()
    p.forEach((v) => ctx.lineTo(v.x, v.y))
    ctx.closePath()
    ctx.stroke()
  }
  ctx.strokeStyle = '#8db8ff'
  ctx.setLineDash([6, 5])
  for (const b of o.control) ctx.strokeRect(b.x + 2, b.y + 2, b.w - 4, b.h - 4)
  ctx.setLineDash([])
}
