import { useEffect, useRef, useState, type PointerEvent } from 'react'

export type Draw = (ctx: CanvasRenderingContext2D, width: number, height: number) => void

/**
 * One accent. Red is reserved for a pulse the checks support; the same line is grey while they
 * do not. Everything else is told apart by line style and label, never by hue.
 */
export const COLORS = { ink: '#191917', muted: '#5c5c57', quiet: '#83837d', grid: '#deded9', axis: '#a9a9a3', pulse: '#cf2a1d', paper: '#f7f7f5' }

/** Room under a plot for its axis labels. */
export const AXIS = 22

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
  const [fonts, setFonts] = useState(false)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
    void document.fonts.ready.then(() => setFonts(true)) // canvas text does not repaint itself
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
      ctx.font = '450 12px "Archivo Variable", sans-serif'
      latest.current(ctx, width, height)
    }
    paint()
    if (!animate || reducedMotion.matches) return
    let id = requestAnimationFrame(function loop() {
      paint()
      id = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(id)
  }, [width, height, animate, revision, fonts])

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

/** Seconds before now, with a line per `step` and a label per `every`. Returns x for a time. */
export function timeAxis(ctx: CanvasRenderingContext2D, w: number, h: number, span: number, step: number, every: number): (ago: number) => number {
  const x = (ago: number) => w - (ago / span) * w
  const base = h - AXIS
  ctx.lineWidth = 1
  for (let s = 0; s <= span; s += step) {
    const px = Math.min(w - 0.5, Math.max(0.5, Math.round(x(s)) + 0.5))
    ctx.strokeStyle = COLORS.grid
    ctx.beginPath()
    ctx.moveTo(px, 0)
    ctx.lineTo(px, base)
    ctx.stroke()
    if (s % every) continue
    ctx.strokeStyle = COLORS.axis
    ctx.beginPath()
    ctx.moveTo(px, base)
    ctx.lineTo(px, base + 5)
    ctx.stroke()
    ctx.fillStyle = COLORS.muted
    ctx.textAlign = s === 0 ? 'right' : s === span ? 'left' : 'center'
    ctx.fillText(s === 0 ? 'now' : `−${s} s`, px, h - 4)
  }
  baseline(ctx, w, base)
  return x
}

export function baseline(ctx: CanvasRenderingContext2D, w: number, y: number): void {
  ctx.strokeStyle = COLORS.axis
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, y + 0.5)
  ctx.lineTo(w, y + 0.5)
  ctx.stroke()
}

export function trace(ctx: CanvasRenderingContext2D, x: ArrayLike<number>, toX: (i: number) => number, toY: (v: number) => number, color: string, width = 1.75, dash: number[] = []): void {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineJoin = 'round'
  ctx.setLineDash(dash)
  ctx.beginPath()
  for (let i = 0; i < x.length; i++) ctx.lineTo(toX(i), toY(x[i]))
  ctx.stroke()
  ctx.setLineDash([])
}

/** Text with a paper-coloured halo, so that it stays readable where a line crosses it. */
export function note(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, align: CanvasTextAlign = 'left', color = COLORS.muted): void {
  ctx.textAlign = align
  ctx.lineWidth = 4
  ctx.lineJoin = 'round'
  ctx.strokeStyle = COLORS.paper
  ctx.strokeText(text, x, y)
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}
