import type { RGB } from '../dsp/types.ts'

const css = (c: RGB) => `rgb(${c.map((v) => Math.round(Math.min(255, Math.max(0, v)))).join(' ')})`

const PATCHES = ['M156 74q44-18 88 0l4 32q-48-13-96 0Z', 'M223 150l35-6q6 26-12 47l-17-6Z', 'M177 150l-35-6q-6 26 12 47l17-6Z']

/**
 * What the instrument looks at. Solid outline: skin. Dashed outline: background. The same two
 * line styles mark the live picture. In the Lab the figure wears the simulated colours.
 */
export function Face({ regions, control, labels = false }: { regions?: RGB[]; control?: RGB; labels?: boolean }) {
  return (
    <svg className="face" viewBox="0 0 400 300" role="img" aria-label="Measured areas: forehead and both cheeks, compared with the background on either side">
      <defs>
        <pattern id="dots" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="1.7" className="dot" /></pattern>
      </defs>
      {[16, 306].map((x) => <rect key={x} x={x} y="18" width="78" height="176" className="wall" style={{ fill: control && css(control) }} />)}
      <path className="line" style={{ fill: regions && css(regions[0]) }} d="M200 34c-52 0-77 36-77 88 0 60 34 118 77 118s77-58 77-118c0-52-25-88-77-88Z" />
      <path className="line" d="M166 233c-4 30-58 37-88 67M234 233c4 30 58 37 88 67" />
      <path className="line" d="M152 130q14-9 28 0M220 130q14-9 28 0M200 134l-8 34q8 6 16 0M182 204h36" />
      {PATCHES.map((d, i) => <path key={d} d={d} className="skin" style={{ fill: regions ? css(regions[i]) : 'url(#dots)' }} />)}
      {labels && (
        <g className="labels">
          <text x="24" y="212">Background</text>
          <text x="314" y="212">Background</text>
          <path d="M247 84L270 48" /><text x="266" y="42">Skin</text>
        </g>
      )}
    </svg>
  )
}
