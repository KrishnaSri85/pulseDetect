import { expect, it } from 'vitest'
import { controlBoxes, gridGreen, polygonMean, rectMean, type Pixels } from '../src/capture/regions.ts'

function image(width: number, height: number, at: (x: number, y: number) => [number, number, number]): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...at(x, y), 255], (y * width + x) * 4)
  return { data, width, height }
}

it('averages only the pixels inside a polygon', () => {
  const img = image(40, 40, (x, y) => (x >= 10 && x <= 20 && y >= 10 && y <= 20 ? [200, 100, 50] : [0, 0, 0]))
  const r = polygonMean(img, [{ x: 10, y: 10 }, { x: 20, y: 10 }, { x: 20, y: 20 }, { x: 10, y: 20 }])
  expect(r.rgb).toEqual([200, 100, 50])
  expect(r.clipped).toBe(0)
})

it('counts clipped pixels, and treats a region outside the frame as unusable', () => {
  const white = image(20, 20, () => [255, 255, 255])
  expect(polygonMean(white, [{ x: 2, y: 2 }, { x: 15, y: 2 }, { x: 8, y: 15 }]).clipped).toBe(1)
  expect(polygonMean(white, [{ x: 50, y: 50 }, { x: 60, y: 50 }, { x: 55, y: 60 }])).toEqual({ rgb: [0, 0, 0], count: 0, clipped: 1 })
})

it('keeps background patches clear of the face, and gives none when there is no room', () => {
  const face = { x: 220, y: 100, w: 200, h: 260 }
  const boxes = controlBoxes(face, 640, 480)
  expect(boxes).toHaveLength(2)
  for (const b of boxes) expect(b.x + b.w <= face.x - 50 || b.x >= face.x + face.w + 50).toBe(true)
  expect(controlBoxes({ x: 40, y: 20, w: 560, h: 450 }, 640, 480)).toEqual([])
})

it('samples rectangles and the face grid', () => {
  const img = image(40, 40, (x) => [0, x < 20 ? 10 : 90, 0])
  expect(rectMean(img, { x: 0, y: 0, w: 20, h: 40 })[1]).toBe(10)
  expect([...gridGreen(img, { x: 0, y: 0, w: 40, h: 40 }, 2, 1)]).toEqual([10, 90])
})
