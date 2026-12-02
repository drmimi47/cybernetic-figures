import { lazy, Suspense, useEffect, useState } from 'react'

const Home = lazy(() => import('./pages/Home'))
const Manifesto = lazy(() => import('./pages/Manifesto'))
const Lab = lazy(() => import('./pages/Lab'))

/** Three routes, no router library: the home page's story, the manifesto, and a lab for the mannequins. */
function route(path: string) {
  if (path.startsWith('/manifesto')) return 'manifesto'
  if (path.startsWith('/lab')) return 'lab'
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
      {page === 'manifesto' ? <Manifesto /> : page === 'lab' ? <Lab /> : <Home />}
    </Suspense>
  )
}
