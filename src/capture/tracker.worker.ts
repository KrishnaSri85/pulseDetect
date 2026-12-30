import { FaceLandmarker } from '@mediapipe/tasks-vision'

export type Request = { type: 'init'; base: string } | { type: 'detect'; width: number; height: number; pixels: ArrayBuffer }
/** x and y interleaved, normalised to 0-1. */
export type Response = { type: 'ready' } | { type: 'result'; landmarks: Float32Array | null } | { type: 'error'; message: string }

let model: FaceLandmarker
let clock = 0
const reply = (r: Response, transfer: Transferable[] = []) => postMessage(r, { transfer })

/**
 * CPU on purpose. Measured on a laptop with Intel Iris Xe graphics, the GPU delegate saved
 * about 15 ms per detection but spent 6-11 s compiling shaders at start, and then competed
 * with video readback on the main thread. Detection speed matters little here, because every
 * frame is measured whether or not it was tracked.
 */
function load(base: string): Promise<FaceLandmarker> {
  return FaceLandmarker.createFromOptions(
    {
      wasmLoaderPath: `${base}wasm/vision_wasm_module_internal.js`,
      wasmBinaryPath: `${base}wasm/vision_wasm_module_internal.wasm`,
    },
    {
      baseOptions: { modelAssetPath: `${base}models/face_landmarker.task`, delegate: 'CPU' },
      runningMode: 'VIDEO',
      numFaces: 1,
    },
  )
}

addEventListener('message', async ({ data }: MessageEvent<Request>) => {
  try {
    if (data.type === 'init') {
      model = await load(data.base)
      reply({ type: 'ready' })
      return
    }
    const image = new ImageData(new Uint8ClampedArray(data.pixels), data.width, data.height)
    clock = Math.max(clock + 1, Math.round(performance.now())) // MediaPipe requires increasing timestamps
    const found = model.detectForVideo(image, clock).faceLandmarks[0]
    const landmarks = found ? Float32Array.from(found.flatMap((p) => [p.x, p.y])) : null
    reply({ type: 'result', landmarks }, landmarks ? [landmarks.buffer] : [])
  } catch (e) {
    reply({ type: 'error', message: e instanceof Error ? e.message : String(e) })
  }
})
