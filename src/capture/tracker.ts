import type { Point } from './regions.ts'
import type { Request, Response } from './tracker.worker.ts'
import workerUrl from './tracker.worker.ts?worker&url'

/**
 * Main-thread handle to the face-tracking worker. Handles one request at a time.
 *
 * The worker starts from a blob that imports the real script. That is deliberate: a worker
 * loaded from a normal URL takes its Content-Security-Policy from that file's HTTP headers,
 * which a static host may not let us set. A blob worker inherits the page's policy, so the
 * block on outside connections covers MediaPipe wherever the site is hosted.
 */
export class FaceTracker {
  private static shared: Promise<FaceTracker> | null = null

  /** Loaded on first use and then kept: the runtime and model are about 17 MB uncompressed. */
  static get(): Promise<FaceTracker> {
    const pending = (FaceTracker.shared ??= FaceTracker.create())
    pending.catch(() => (FaceTracker.shared = null)) // allow a retry after a network failure
    return pending
  }

  private static async create(): Promise<FaceTracker> {
    const script = new URL(workerUrl, import.meta.url).href
    const blob = URL.createObjectURL(new Blob([`import ${JSON.stringify(script)}`], { type: 'text/javascript' }))
    const tracker = new FaceTracker(new Worker(blob, { type: 'module' }))
    try {
      await tracker.send({ type: 'init', base: new URL(import.meta.env.BASE_URL, document.baseURI).href })
    } catch (e) {
      tracker.worker.terminate()
      throw e
    } finally {
      URL.revokeObjectURL(blob)
    }
    return tracker
  }

  private worker: Worker
  private pending: { resolve: (r: Response) => void; reject: (e: Error) => void } | null = null

  private constructor(worker: Worker) {
    this.worker = worker
    worker.onmessage = ({ data }: MessageEvent<Response>) => {
      const p = this.pending
      this.pending = null
      if (data.type === 'error') p?.reject(new Error(`Face tracking failed: ${data.message}`))
      else p?.resolve(data)
    }
    worker.onerror = () => {
      this.pending?.reject(new Error('The face tracker could not start. Check your connection and reload.'))
      this.pending = null
      FaceTracker.shared = null
    }
  }

  get busy(): boolean {
    return this.pending !== null
  }

  private send(request: Request, transfer: Transferable[] = []): Promise<Response> {
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject }
      this.worker.postMessage(request, transfer)
    })
  }

  /** Finds a face. Takes ownership of the image's memory instead of copying it. */
  async detect(image: ImageData): Promise<Point[] | null> {
    const { width, height, data } = image
    const r = await this.send({ type: 'detect', width, height, pixels: data.buffer as ArrayBuffer }, [data.buffer])
    if (r.type !== 'result' || !r.landmarks) return null
    const points: Point[] = []
    for (let i = 0; i < r.landmarks.length; i += 2) points.push({ x: r.landmarks[i], y: r.landmarks[i + 1] })
    return points
  }
}
