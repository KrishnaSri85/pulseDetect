import type { RGB } from '../dsp/types.ts'

export interface Point { x: number; y: number }
export interface Box { x: number; y: number; w: number; h: number }

/** The parts of canvas ImageData used here, so tests can run without a DOM. */
export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

/**
 * Skin regions as MediaPipe face-mesh landmark indices. Forehead and cheeks are well supplied
 * with blood and hardly move with expression. Eyes, mouth, brows and hairline are left out.
 * A pair means the midpoint between two landmarks.
 */
type Vertex = number | [number, number]
const FOREHEAD: Vertex[] = [
  [103, 104], [67, 69], [109, 108], [10, 151], [338, 337], [297, 299], [332, 333],
  [333, 334], [299, 296], [337, 336], [151, 9], [108, 107], [69, 66], [104, 105],
]
// "Left" and "right" are the person's own.
const RIGHT_CHEEK: Vertex[] = [117, 118, 119, 100, 36, 205, 187, 123]
const LEFT_CHEEK: Vertex[] = [346, 347, 348, 329, 266, 425, 411, 352]
/** Same order as REGION_NAMES. */
const REGIONS = [FOREHEAD, LEFT_CHEEK, RIGHT_CHEEK]

/** Converts normalised landmarks to the three region polygons, in pixels. */
export function regionPolygons(landmarks: Point[], width: number, height: number): Point[][] {
  const at = (i: number) => ({ x: landmarks[i].x * width, y: landmarks[i].y * height })
  return REGIONS.map((vertices) =>
    vertices.map((v) => {
      if (typeof v === 'number') return at(v)
      const [a, b] = v.map(at)
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    }),
  )
}

export function boundingBox(points: Point[]): Box {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const p of points) {
    x0 = Math.min(x0, p.x)
    y0 = Math.min(y0, p.y)
    x1 = Math.max(x1, p.x)
    y1 = Math.max(y1, p.y)
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** Mean colour inside a polygon (scanline fill), and the share of clipped pixels. */
export function polygonMean(img: Pixels, polygon: Point[]): { rgb: RGB; count: number; clipped: number } {
  const { data, width, height } = img
  const box = boundingBox(polygon)
  let r = 0
  let g = 0
  let b = 0
  let count = 0
  let clipped = 0
  for (let y = Math.max(0, Math.ceil(box.y)); y <= Math.min(height - 1, box.y + box.h); y++) {
    const xs: number[] = []
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const p = polygon[i]
      const q = polygon[j]
      if (p.y > y !== q.y > y) xs.push(p.x + ((y - p.y) / (q.y - p.y)) * (q.x - p.x))
    }
    xs.sort((a, c) => a - c)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = Math.max(0, Math.ceil(xs[k]))
      const to = Math.min(width - 1, Math.floor(xs[k + 1]))
      for (let x = from; x <= to; x++) {
        const o = (y * width + x) * 4
        const [pr, pg, pb] = [data[o], data[o + 1], data[o + 2]]
        if (pr > 252 || pg > 252 || pb > 252 || pr + pg + pb < 24) clipped++
        r += pr
        g += pg
        b += pb
        count++
      }
    }
  }
  return { rgb: count ? [r / count, g / count, b / count] : [0, 0, 0], count, clipped: count ? clipped / count : 1 }
}

export function rectMean(img: Pixels, box: Box, step = 2): RGB {
  const { data, width, height } = img
  const x1 = Math.min(width, Math.floor(box.x + box.w))
  const y1 = Math.min(height, Math.floor(box.y + box.h))
  let r = 0
  let g = 0
  let b = 0
  let n = 0
  for (let y = Math.max(0, Math.floor(box.y)); y < y1; y += step) {
    for (let x = Math.max(0, Math.floor(box.x)); x < x1; x += step) {
      const o = (y * width + x) * 4
      r += data[o]
      g += data[o + 1]
      b += data[o + 2]
      n++
    }
  }
  return n ? [r / n, g / n, b / n] : [0, 0, 0]
}

/**
 * Background patches for the negative control: strips either side of the head, above the
 * shoulders and clear of the face by a quarter of its width. Empty if there is no room.
 */
export function controlBoxes(face: Box, width: number, height: number): Box[] {
  const margin = face.w * 0.25
  const bottom = Math.min(height, face.y + face.h * 0.7)
  const minWidth = width * 0.06
  if (bottom < height * 0.1) return []
  const left = { x: 0, y: 0, w: face.x - margin, h: bottom }
  const x = face.x + face.w + margin
  const right = { x, y: 0, w: width - x, h: bottom }
  return [left, right].filter((b) => b.w >= minWidth)
}

/** Mean green per grid cell over the face box. */
export function gridGreen(img: Pixels, face: Box, cols: number, rows: number): Float32Array {
  const sum = new Float32Array(cols * rows)
  const n = new Uint16Array(cols * rows)
  const { data, width, height } = img
  const y1 = Math.min(height, face.y + face.h)
  const x1 = Math.min(width, face.x + face.w)
  for (let y = Math.max(0, Math.ceil(face.y)); y < y1; y += 2) {
    const row = Math.floor(((y - face.y) / face.h) * rows) * cols
    for (let x = Math.max(0, Math.ceil(face.x)); x < x1; x += 2) {
      const c = row + Math.floor(((x - face.x) / face.w) * cols)
      sum[c] += data[(y * width + x) * 4 + 1]
      n[c]++
    }
  }
  for (let c = 0; c < sum.length; c++) if (n[c]) sum[c] /= n[c]
  return sum
}
