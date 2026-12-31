import { useEffect, useState } from 'react'
import { Instrument } from './Instrument.tsx'
import { Lab } from './Lab.tsx'
import { Method } from './Method.tsx'

const PAGES = { '': 'Instrument', lab: 'Lab', method: 'How it works' } as const
type Page = keyof typeof PAGES

/** Addresses look like #/method/3: a page, then optionally a step on it. */
function parse(): { page: Page; step: string | undefined } {
  const [key = '', step] = location.hash.replace(/^#\/?/, '').split('/')
  return { page: key in PAGES ? (key as Page) : '', step }
}

export function App() {
  const [{ page, step }, setRoute] = useState(parse)
  useEffect(() => {
    const onHash = () => setRoute(parse())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    document.title = page ? `${PAGES[page]} · pulseDetect` : 'pulseDetect'
    const target = step && document.getElementById(`step-${step}`)
    if (target) target.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [page, step])

  return (
    <>
      <header className="top">
        <a className="brand" href="#/">
          {/* Solid: the skin that is measured. Hollow: the background it is compared with. */}
          <svg viewBox="0 0 26 12" aria-hidden="true"><rect width="12" height="12" /><rect x="15" y="1" width="10" height="10" /></svg>
          pulseDetect
        </a>
        <nav aria-label="Main">
          {Object.entries(PAGES).map(([key, label]) => (
            <a key={key} href={`#/${key}`} aria-current={page === key ? 'page' : undefined}>{label}</a>
          ))}
        </nav>
      </header>
      <main>
        {page === '' && <Instrument />}
        {page === 'lab' && <Lab />}
        {page === 'method' && <Method />}
      </main>
      <footer>
        <p>Experimental. Not a medical device.</p>
        <a href="https://github.com/KrishnaSri85/pulseDetect">Source code</a>
      </footer>
    </>
  )
}
