import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import Reveal from '../components/Reveal'
import { useNear } from '../components/useNear'
import { DemoStage } from '../demo/DemoStage'
import { anchorOf } from '../pages/order'
import { DEMO_COPY } from './demoCopy'
import './demo.css'

/** The demo (added 2026-12-09, the author's ask, after linear.app's home page, which shows a staged, partly working
 *  replica of its app): Figurant on a sample plan, after the story, Posable and the walk-through, as the "now you try"
 *  (placement C). Its face since the same evening (the author's design, after Google's image editor and Rhino's
 *  Layout): a dark stage with a white sheet in its middle holding the plan at a true scale, a rail of the six plugins at
 *  the left, each opening a frosted panel, a prompt pill at the foot, undo and redo at the top right (demo/DemoApp.tsx).
 *  Nothing talks to a server: its code and data (public/data/demo.json, public/data/demo/, scripts/export_demo.py) load
 *  only once the section is near and the screen is wide enough; below DEMO_MIN_PX the stage is shown greyed out with
 *  one line asking for a larger screen (no phone version, the author's decision).
 *  On the dev server only, ?demo=classic in the address shows the window as it was before (demo/classic/), for
 *  comparison; a build leaves it out. */

/** px: the narrowest screen the window works on (a tablet held wide and up); under it, the placeholder */
export const DEMO_MIN_PX = 900

const DemoApp = lazy(() => import('../demo/DemoApp'))
/** the window before its new face, on the dev server only (like the page's ruler, pages/Home.tsx) */
const ClassicApp = import.meta.env.DEV ? lazy(() => import('../demo/classic/ClassicApp')) : null

/** the address asks for the classic window (?demo=classic) */
export const wantsClassic = (search: string) => new URLSearchParams(search).get('demo') === 'classic'

/** the screen is at least DEMO_MIN_PX wide, kept up to date */
function useWide(): boolean {
  const query = `(min-width: ${DEMO_MIN_PX}px)`
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setWide(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return wide
}

export default function Demo() {
  const root = useRef<HTMLElement>(null)
  const near = useNear(root)
  const wide = useWide()
  const Classic = ClassicApp && wantsClassic(window.location.search) ? ClassicApp : null
  return (
    <section className="section demo" {...anchorOf('demo')} aria-labelledby="demo-title" ref={root}>
      <div className="wrap">
        <Reveal className="section__head">
          <h2 className="h1" id="demo-title">
            {DEMO_COPY.title}
          </h2>
          <p className="lead section__lead">{DEMO_COPY.lead}</p>
        </Reveal>
        {/* a plain block, not a Reveal: the window's frosted chrome (backdrop-filter) inside a running fade and lift
            stalls Chrome (styles/base.css) */}
        <div className="demo__frame">
          {wide && near ? (
            <Suspense fallback={<DemoStage loading />}>{Classic ? <Classic /> : <DemoApp />}</Suspense>
          ) : (
            <DemoStage small={!wide} />
          )}
        </div>
      </div>
    </section>
  )
}
