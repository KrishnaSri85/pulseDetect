import type { RGB } from '../dsp/types.ts'

const css = (c: RGB) => `rgb(${c.map((v) => Math.round(Math.min(255, Math.max(0, v)))).join(' ')})`

/** Schematic subject: where the instrument looks. In the Lab it wears the simulated colours. */
export function Face({ regions, control, skin }: { regions?: RGB[]; control?: RGB; skin?: RGB }) {
  const patch = (i: number) => ({ fill: regions ? css(regions[i]) : '#ff5a6e33', stroke: '#ff7485', strokeWidth: 1.5 })
  const wall = { fill: control ? css(control) : '#7fb0ff1f', stroke: '#8db8ff', strokeWidth: 1.5, strokeDasharray: '5 4' }
  return (
    <svg className="face" viewBox="0 0 400 300" role="img" aria-label="Measured areas: forehead and both cheeks, with background patches on either side as a control">
      <rect x="14" y="14" width="78" height="170" {...wall} />
      <rect x="308" y="14" width="78" height="170" {...wall} />
      <path d="M200 30c-52 0-78 36-78 88 0 62 34 122 78 122s78-60 78-122c0-52-26-88-78-88Z" fill={skin ? css(skin) : 'none'} stroke="#c9d3e0" strokeWidth="2" />
      <path d="M160 228c-6 30-60 36-92 72M240 228c6 30 60 36 92 72" fill="none" stroke="#c9d3e0" strokeWidth="2" />
      <path d="M150 122q16-12 32 0M218 122q16-12 32 0M200 126l-9 38q9 7 18 0M178 196q22 14 44 0" fill="none" stroke={skin ? '#14202e99' : '#c9d3e0'} strokeWidth="2" strokeLinecap="round" />
      <path d="M156 62q44-20 88 0l4 34q-48-14-96 0Z" {...patch(0)} />
      <path d="M222 146l36-6q6 26-12 48l-18-6Z" {...patch(1)} />
      <path d="M178 146l-36-6q-6 26 12 48l18-6Z" {...patch(2)} />
    </svg>
  )
}
