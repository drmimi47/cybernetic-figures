import { lazy, Suspense, type ComponentType } from 'react'
import Opening from '../story/Opening'
import Story from '../story/Story'
import Nav from '../components/Nav'
import Footer from '../components/Footer'
import Faq from '../sections/Faq'
import Hosts from '../sections/Hosts'
import HowItWorks from '../sections/HowItWorks'
import Library from '../sections/Library'
import Plugins from '../sections/Plugins'
import Posable from '../sections/Posable'
import Positioning from '../sections/Positioning'
import QuestionBanner from '../sections/QuestionBanner'
import Showcase from '../sections/Showcase'
import SystemFlow from '../sections/SystemFlow'
import Values from '../sections/Values'
import WalkThrough from '../sections/WalkThrough'
import Closing from '../sections/Closing'
import Demo from '../sections/Demo'
import { ORDER, type PageKey } from './order'
import '../sections/sections.css'

/** the debug ruler, a dev tool: on the dev server only, so the published site has none of it (2026-12-09; until then
 *  `?ruler` showed it on a build too) */
const DebugRuler = import.meta.env.DEV ? lazy(() => import('../components/DebugRuler')) : null

/** Each section's component, by its key. The order is not here: it is ORDER's (pages/order.ts). Every body, the
 *  Render section and Under the hood are no longer sections of their own (2026-12-07: order.ts `RetiredKey`). */
const SECTIONS: Record<PageKey, ComponentType> = {
  opening: Opening,
  question: QuestionBanner,
  how: HowItWorks,
  story: Story,
  library: Library,
  posable: Posable,
  plugins: Plugins,
  walk: WalkThrough,
  demo: Demo,
  showcase: Showcase,
  system: SystemFlow,
  hosts: Hosts,
  compare: Positioning,
  values: Values,
  faq: Faq,
  closing: Closing,
}

export default function Home() {
  return (
    <>
      <Nav />
      {/* .home: each section ends on the section rule (sections.css) */}
      <main className="home">
        {ORDER.map(({ key }) => {
          const Section = SECTIONS[key]
          return <Section key={key} />
        })}
      </main>
      <Footer />
      {DebugRuler && (
        <Suspense fallback={null}>
          <DebugRuler />
        </Suspense>
      )}
    </>
  )
}
