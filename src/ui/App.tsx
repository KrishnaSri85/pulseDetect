import { useEffect, useState } from 'react'
import { Instrument } from './Instrument.tsx'
import { Lab } from './Lab.tsx'
import { Method } from './Method.tsx'

const PAGES = { '': 'Instrument', lab: 'Lab', method: 'How it works' } as const
type Page = keyof typeof PAGES

function currentPage(): Page {
  const key = location.hash.replace(/^#\/?/, '')
  return key in PAGES ? (key as Page) : ''
}

export function App() {
  const [page, setPage] = useState(currentPage)
  useEffect(() => {
    const onHash = () => {
      setPage(currentPage())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  return (
    <>
      <header className="top">
        <a className="brand" href="#/">pulseDetect</a>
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
        <p>
          An engineering demonstration, not a medical device. Do not use it to make decisions about your health.
        </p>
        <a href="https://github.com/KrishnaSri85/pulseDetect">Source code</a>
      </footer>
    </>
  )
}
