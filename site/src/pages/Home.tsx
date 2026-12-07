import type { ComponentType } from 'react'
import Opening from '../story/Opening'
import Story from '../story/Story'
import Nav from '../components/Nav'
import DebugRuler from '../components/DebugRuler'
import Footer from '../components/Footer'
import EveryBody from '../sections/EveryBody'
import Faq from '../sections/Faq'
import Hosts from '../sections/Hosts'
import HowItWorks from '../sections/HowItWorks'
import Library from '../sections/Library'
import Plugins from '../sections/Plugins'
import Posable from '../sections/Posable'
import RenderPrompt from '../sections/RenderPrompt'
import Positioning from '../sections/Positioning'
import Showcase from '../sections/Showcase'
import SystemFlow from '../sections/SystemFlow'
import Values from '../sections/Values'
import WalkThrough from '../sections/WalkThrough'
import Closing from '../sections/Closing'
import { ORDER, type SectionKey } from './order'
import '../sections/sections.css'

/** Each section's component, by its key. The order is not here: it is ORDER's (pages/order.ts). */
const SECTIONS: Record<SectionKey, ComponentType> = {
  opening: Opening,
  how: HowItWorks,
  story: Story,
  library: Library,
  'every-body': EveryBody,
  posable: Posable,
  plugins: Plugins,
  'render-prompt': RenderPrompt,
  walk: WalkThrough,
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
      <main>
        {ORDER.map(({ key }) => {
          const Section = SECTIONS[key]
          return <Section key={key} />
        })}
      </main>
      <Footer />
      <DebugRuler />
    </>
  )
}
