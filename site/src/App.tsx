import { lazy, Suspense, useEffect, useState } from 'react'

const Home = lazy(() => import('./pages/Home'))
// the mannequins' lab is a dev tool: on the dev server only, so the published site has none of it (2026-12-09)
const Lab = import.meta.env.DEV ? lazy(() => import('./pages/Lab')) : null

/** Two routes, no router library: the home page's story, and a lab for the mannequins (dev only). The manifesto page
 *  went on 2026-12-10 (the author's ask: not shown any more); an old /manifesto link lands on the home page. */
function route(path: string) {
  if (import.meta.env.DEV && path.startsWith('/lab')) return 'lab'
  return 'home'
}

export function go(path: string) {
  window.history.pushState({}, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
  window.scrollTo({ top: 0 })
}

export default function App() {
  const [page, setPage] = useState(() => route(window.location.pathname))
  useEffect(() => {
    const on = () => setPage(route(window.location.pathname))
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [])
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh' }} />}>
      {page === 'lab' && Lab ? <Lab /> : <Home />}
    </Suspense>
  )
}
