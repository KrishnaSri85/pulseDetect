// Serve MediaPipe's runtime from our own origin instead of a CDN. The app loads it inside a
// module worker, so only the ES-module build is copied.
import { copyFileSync, mkdirSync, rmSync } from 'node:fs'

const from = 'node_modules/@mediapipe/tasks-vision/wasm'
rmSync('public/wasm', { recursive: true, force: true })
mkdirSync('public/wasm', { recursive: true })
for (const ext of ['js', 'wasm']) {
  copyFileSync(`${from}/vision_wasm_module_internal.${ext}`, `public/wasm/vision_wasm_module_internal.${ext}`)
}
