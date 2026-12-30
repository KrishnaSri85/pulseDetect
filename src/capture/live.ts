import { Session, type Reading } from '../dsp/session.ts'
import { GRID, pulseMap, type GridFrame } from '../dsp/pulsemap.ts'
import { WINDOW } from '../dsp/analyze.ts'
import { FaceTracker } from './tracker.ts'
import type { RGB } from '../dsp/types.ts'
import { boundingBox, controlBoxes, gridGreen, polygonMean, rectMean, regionPolygons, type Box, type Point } from './regions.ts'

/** Longest side of the frame that is analysed. More pixels cost time and add little. */
const MAX_WIDTH = 640
/** Seconds of "no face" answers before the signal is discarded. */
const FACE_TIMEOUT = 0.5
/** Seconds without any answer. Longer, because a late tracker is not a missing face. */
const TRACKER_TIMEOUT = 2

export interface Overlay {
  width: number
  height: number
  polygons: Point[][]
  control: Box[]
  face: Box
  map: Float32Array | null
}

export interface LiveEvents {
  /** Every processed frame. overlay is null when no face is visible. */
  onFrame(overlay: Overlay | null): void
  onReading(reading: Reading): void
  onEnded(): void
  onError(error: Error): void
}

/** Runs the pipeline on a <video>: a camera stream or a local file. Pixels stay in this tab. */
export class LiveSource {
  readonly session = new Session()
  /** Measured, not assumed: smoothed milliseconds of main-thread work per frame. */
  frameMs = 0
  /** Smoothed milliseconds per face detection, in the worker. */
  trackMs = 0
  private canvas = document.createElement('canvas')
  private ctx = this.canvas.getContext('2d', { willReadFrequently: true })!
  private stream: MediaStream | null = null
  private url: string | null = null
  private stopped = false
  private lastFace = -Infinity
  private faceMissing = false
  private nextTrack = 0
  private lastTime = -Infinity
  private smooth: Point[] | null = null
  private tracker: FaceTracker | null = null
  private grid: GridFrame[] = []
  private map: Float32Array | null = null

  private video: HTMLVideoElement
  private events: LiveEvents

  constructor(video: HTMLVideoElement, events: LiveEvents) {
    this.video = video
    this.events = events
  }

  async startCamera(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('Camera API unavailable', 'NotSupportedError')
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
    })
    if (this.stopped) return stream.getTracks().forEach((t) => t.stop())
    this.stream = stream
    stream.getVideoTracks()[0].addEventListener('ended', () => {
      if (!this.stopped) this.events.onEnded()
    })
    this.video.srcObject = stream
    await this.run()
  }

  async startFile(file: File): Promise<void> {
    this.url = URL.createObjectURL(file)
    this.video.srcObject = null
    this.video.src = this.url
    this.video.onended = () => !this.stopped && this.events.onEnded()
    await this.run()
  }

  private async run(): Promise<void> {
    // Everything must be ready before a file starts playing, or its first seconds are lost.
    if (this.stream) await this.video.play()
    else await firstFrame(this.video)
    this.tracker = await FaceTracker.get()
    await this.tracker.detect(this.grab()) // the first detection is slow; do it on a still frame
    if (this.stopped) return
    await this.video.play()
    const step = (time: number) => {
      if (this.stopped) return
      try {
        this.process(time)
      } catch (e) {
        this.events.onError(e as Error)
        return
      }
      schedule()
    }
    // requestVideoFrameCallback fires once per real frame, with that frame's own timestamp.
    const schedule = () => {
      if ('requestVideoFrameCallback' in this.video) this.video.requestVideoFrameCallback((_, meta) => step(meta.mediaTime))
      else requestAnimationFrame(() => step((this.video as HTMLVideoElement).currentTime))
    }
    schedule()
  }

  /** Copies the current video frame into memory. */
  private grab(): ImageData {
    const { video, canvas, ctx } = this
    const scale = Math.min(1, MAX_WIDTH / video.videoWidth)
    const width = Math.round(video.videoWidth * scale)
    const height = Math.round(video.videoHeight * scale)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    ctx.drawImage(video, 0, 0, width, height)
    return ctx.getImageData(0, 0, width, height)
  }

  /**
   * The signal needs every frame; the tracker does not. Detection runs in a worker at its own
   * pace, and each frame is measured with the most recent landmarks. A slow device therefore
   * follows movement less closely but still samples the pulse at the full camera rate.
   */
  private track(image: ImageData, t: number): void {
    const began = performance.now()
    if (this.tracker!.busy || began < this.nextTrack) return
    this.tracker!.detect(image).then((found) => {
      if (this.stopped) return
      const took = performance.now() - began
      this.trackMs += (took - this.trackMs) * (this.trackMs ? 0.1 : 1)
      // Rest as long as it worked, to leave slow and battery-powered devices some headroom.
      this.nextTrack = performance.now() + took
      this.faceMissing = !found
      if (!found) return
      this.lastFace = t
      // Light smoothing stops landmark jitter from shaking the region edges.
      const previous = this.smooth
      this.smooth = previous ? found.map((p, i) => ({ x: (p.x + previous[i].x) / 2, y: (p.y + previous[i].y) / 2 })) : found
    }, (e: Error) => !this.stopped && this.events.onError(e))
  }

  private process(t: number): void {
    const { session } = this
    if (t <= this.lastTime || !this.video.videoWidth) return
    this.lastTime = t
    const began = performance.now()
    const image = this.grab()
    const { width, height } = image

    if (!this.smooth || t - this.lastFace > (this.faceMissing ? FACE_TIMEOUT : TRACKER_TIMEOUT)) {
      session.reset()
      this.grid = []
      this.map = null
      this.smooth = null
      this.track(image, t)
      this.events.onFrame(null)
      return
    }

    const face = boundingBox(this.smooth.map((p) => ({ x: p.x * width, y: p.y * height })))
    const polygons = regionPolygons(this.smooth, width, height)
    const means = polygons.map((p) => polygonMean(image, p))
    const control = controlBoxes(face, width, height)
    const patches = control.map((b) => rectMean(image, b))
    const area = control.map((b) => b.w * b.h)
    const total = area.reduce((a, b) => a + b, 0)
    const controlMean = control.length
      ? ([0, 1, 2].map((c) => patches.reduce((s, p, i) => s + (p[c] * area[i]) / total, 0)) as RGB)
      : null

    this.grid.push({ t, cells: gridGreen(image, face, GRID.cols, GRID.rows) })
    while (this.grid[0].t < t - WINDOW - 1) this.grid.shift()

    const centre = rectMean(image, { x: width / 4, y: height / 4, w: width / 2, h: height / 2 }, 4)
    const updated = session.push(
      {
        t,
        regions: means.map((m) => m.rgb),
        control: controlMean,
        face: { x: (face.x + face.w / 2) / face.w, y: (face.y + face.h / 2) / face.w },
        clipped: Math.max(...means.map((m) => m.clipped)),
      },
      (centre[0] + centre[1] + centre[2]) / 3,
    )
    this.track(image, t) // last use of the pixels: their memory moves to the worker
    if (updated) {
      const { analysis, reading } = session
      this.map = reading!.bpm === null ? null : pulseMap(this.grid, analysis!.pulse, analysis!.t)
      this.events.onReading(reading!)
    }
    this.frameMs += (performance.now() - began - this.frameMs) * 0.1
    this.events.onFrame({ width, height, polygons, control, face, map: this.map })
  }

  stop(): void {
    this.stopped = true
    this.stream?.getTracks().forEach((t) => t.stop())
    this.video.onended = null
    this.video.pause()
    this.video.srcObject = null
    if (this.url) {
      this.video.removeAttribute('src')
      this.video.load()
      URL.revokeObjectURL(this.url)
    }
  }
}

function firstFrame(video: HTMLVideoElement): Promise<void> {
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return Promise.resolve()
  return new Promise((resolve, reject) => {
    video.addEventListener('loadeddata', () => resolve(), { once: true })
    video.addEventListener('error', () => reject(new DOMException('Unreadable video', 'NotSupportedError')), { once: true })
  })
}

/** Turns a browser error into something a person can act on. */
export function explainError(e: unknown): { title: string; detail: string } {
  const name = e instanceof Error ? e.name : ''
  if (!window.isSecureContext)
    return { title: 'This page is not on HTTPS', detail: 'Browsers only allow camera access on HTTPS or localhost. Open the secure address.' }
  switch (name) {
    case 'NotAllowedError':
      return { title: 'Camera permission is blocked', detail: 'Allow the camera from the icon in your address bar, then try again. You can also use a video file, or the Lab, without a camera.' }
    case 'NotFoundError':
    case 'OverconstrainedError':
      return { title: 'No camera found', detail: 'Connect a camera and try again, open a video file, or use the Lab.' }
    case 'NotReadableError':
    case 'AbortError':
      return { title: 'The camera is busy', detail: 'Another app is probably using it. Close video-call apps and try again.' }
    case 'NotSupportedError':
      return { title: 'This can’t be played here', detail: 'The browser does not support this camera or video format. Try a current version of Chrome, Edge, Safari or Firefox.' }
    default:
      return { title: 'Something stopped the measurement', detail: e instanceof Error && e.message ? e.message : 'Reload the page and try again.' }
  }
}
