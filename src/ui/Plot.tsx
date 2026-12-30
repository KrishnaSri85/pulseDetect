import { useEffect, useRef, useState, type PointerEvent } from 'react'

export type Draw = (ctx: CanvasRenderingContext2D, width: number, height: number) => void

export const COLORS = {
  ink: '#14202e', muted: '#55606e', grid: '#f6dcde', gridStrong: '#eebfc3',
  pen: '#c8102e', green: '#00845f', blue: '#2b62c4',
}

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

/** A canvas that redraws on every animation frame, or only on `revision` when motion is reduced. */
export function Plot({ draw, height, label, revision, animate = false, tooltip }: {
  draw: Draw
  height: number
  /** Text alternative for the drawing. */
  label: string
  revision: unknown
  animate?: boolean
  /** Text for the pointer position, given as a fraction of the width. */
  tooltip?: (fraction: number) => string | null
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const latest = useRef(draw)
  latest.current = draw
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
    observer.observe(canvas.current!.parentElement!)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const el = canvas.current!
    const paint = () => {
      if (!width) return
      const dpr = Math.min(devicePixelRatio || 1, 2)
      if (el.width !== width * dpr || el.height !== height * dpr) {
        el.width = width * dpr
        el.height = height * dpr
      }
      const ctx = el.getContext('2d')!
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)
      ctx.font = '500 12px "Archivo Variable", sans-serif'
      latest.current(ctx, width, height)
    }
    paint()
    if (!animate || reducedMotion.matches) return
    let id = requestAnimationFrame(function loop() {
      paint()
      id = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(id)
  }, [width, height, animate, revision])

  const text = hover !== null && tooltip ? tooltip(hover) : null
  const move = (e: PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect()
    setHover((e.clientX - box.left) / box.width)
  }
  return (
    <div className="plot" style={{ height }} onPointerMove={tooltip && move} onPointerLeave={() => setHover(null)}>
      <canvas ref={canvas} role="img" aria-label={label} style={{ height }} />
      {text && (
        <>
          <i className="crosshair" style={{ left: `${hover! * 100}%` }} />
          <span className="tip" style={hover! < 0.5 ? { left: `calc(${hover! * 100}% + 10px)` } : { right: `calc(${(1 - hover!) * 100}% + 10px)` }}>
            {text}
          </span>
        </>
      )}
    </div>
  )
}

/** Chart-recorder paper. */
export function paper(ctx: CanvasRenderingContext2D, w: number, h: number, step: number, offset = 0): void {
  for (const [size, color] of [[step / 5, COLORS.grid], [step, COLORS.gridStrong]] as const) {
    if (size < 5) continue
    ctx.strokeStyle = color
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = w - (offset % size); x > 0; x -= size) {
      ctx.moveTo(Math.round(x) + 0.5, 0)
      ctx.lineTo(Math.round(x) + 0.5, h)
    }
    for (let y = 0; y <= h; y += size) {
      ctx.moveTo(0, Math.round(y) + 0.5)
      ctx.lineTo(w, Math.round(y) + 0.5)
    }
    ctx.stroke()
  }
}
