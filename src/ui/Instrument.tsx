import { useEffect, useRef, useState } from 'react'
import { explainError, LiveSource, type Overlay } from '../capture/live.ts'
import { GRID } from '../dsp/pulsemap.ts'
import { Session } from '../dsp/session.ts'
import type { Sample } from '../dsp/types.ts'
import { download, record, type Entry } from './bench.ts'
import { Face } from './Face.tsx'
import { CheckRail, CheckTable, Figure, PulseStrip, Readout, RecordStrip, SignalPath } from './Panels.tsx'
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
      {phase !== 'idle' && <h1 className="sr-only">Instrument</h1>}
      <div className="device">
        <div className={`stage ${mirrored ? 'mirrored' : ''} ${active ? 'on' : ''}`}>
          <video ref={video} playsInline muted aria-label="Input video" />
          <canvas ref={overlay} aria-hidden="true" />
          {!active && <Face labels />}
        </div>
        <div className="side">
          {active && <Readout session={session} faceVisible={faceVisible} />}
          {phase === 'starting' && (
            <section className="readout" data-state="starting">
              <div role="status"><h2>Starting</h2></div>
              <Figure bpm={null} state="off" filled={0} />
              <p>Allow the camera if your browser asks. The first visit also loads the face model.</p>
            </section>
          )}
          {phase === 'idle' && (problem ? (
            <div className="intro problem" role="alert">
              <h1>{problem.title}</h1>
              <p>{problem.detail}</p>
            </div>
          ) : (
            <div className="intro">
              <h1>Measure your pulse with a camera</h1>
              <p>Each heartbeat changes the colour of your skin slightly. pulseDetect looks for that change, and gives a number only when the signal holds up.</p>
            </div>
          ))}
          <div className="actions">
            {phase === 'idle' ? (
              <>
                <button className="primary" onClick={() => start()}>{problem ? 'Try again' : 'Start camera'}</button>
                <button onClick={() => file.current!.click()}>Open a video file</button>
                <a href="#/lab">No camera? Use the Lab</a>
              </>
            ) : (
              <>
                <button className="primary" onClick={stop}>{phase === 'ended' ? 'Close' : phase === 'starting' ? 'Cancel' : 'Stop'}</button>
                {active && <button onClick={saveTrace} disabled={!session.analysis} title="Colour averages only, no video">Save signal</button>}
                {active && (
                  <label className="toggle">
                    <input type="checkbox" checked={mapOn} onChange={(e) => {
                      showMap.current = e.target.checked
                      setMapOn(e.target.checked)
                    }} />
                    Pulse map
                  </label>
                )}
              </>
            )}
            <input ref={file} type="file" accept="video/*" hidden onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void start(f)
            }} />
          </div>
        </div>
        <PulseStrip session={session} revision={revision} animate={phase === 'running'} />
        <CheckRail session={session} />
      </div>
      <div className="under">
        <p>
          {active && source.current ? (
            <>Solid outline: skin. Dashed: background. Dots: where the pulse shows{mapOn ? '' : ' (off)'}. {source.current.frameMs.toFixed(0)} ms per frame, face tracking {source.current.trackMs.toFixed(0)} ms.</>
          ) : (
            <>Video is processed in this tab. It is never uploaded or stored.</>
          )}
        </p>
        <CheckTable session={session} />
      </div>
      {active ? (
        <>
          <RecordStrip history={history.current} revision={revision} />
          <SignalPath session={session} revision={revision} animate={phase === 'running'} />
          <Reference reading={session.reading} />
        </>
      ) : (
        <div className="notes">
          <section>
            <h2>For a good signal</h2>
            <ul>
              <li>Face a window or a soft, steady lamp.</li>
              <li>Sit close, with some wall visible on both sides.</li>
              <li>Keep still and quiet for 15 seconds.</li>
            </ul>
          </section>
          <section>
            <h2>Then try to fool it</h2>
            <ul>
              <li>Point the camera at a photo of a face.</li>
              <li>Play a flashing video beside you.</li>
              <li>Nod to a beat, or cover your forehead.</li>
            </ul>
          </section>
        </div>
      )}
    </>
  )
}

/** Drawn over the picture: solid outlines for skin, dashed for background, dots for the pulse. */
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
      // One dot per measured cell. Its area grows with the size of the change, so the picture
      // shows the real resolution of the map and the face stays visible.
      ctx.fillStyle = '#ff4a38'
      map.forEach((v, i) => {
        const r = Math.sqrt(Math.min(1, Math.max(0, v / top))) * Math.min(cw, ch) * 0.36
        if (r < 0.8) return
        ctx.beginPath()
        ctx.arc(face.x + ((i % GRID.cols) + 0.5) * cw, face.y + (Math.floor(i / GRID.cols) + 0.5) * ch, r, 0, 2 * Math.PI)
        ctx.fill()
      })
      ctx.restore()
    }
  }
  ctx.lineWidth = 2
  ctx.strokeStyle = '#ffffff'
  for (const p of o.polygons) {
    ctx.beginPath()
    p.forEach((v) => ctx.lineTo(v.x, v.y))
    ctx.closePath()
    ctx.stroke()
  }
  ctx.lineWidth = 1.5
  ctx.setLineDash([6, 5])
  for (const b of o.control) ctx.strokeRect(b.x + 2, b.y + 2, b.w - 4, b.h - 4)
  ctx.setLineDash([])
}
