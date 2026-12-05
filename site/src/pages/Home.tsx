import Opening from '../story/Opening'
import Story from '../story/Story'
import Nav from '../components/Nav'
import DebugRuler from '../components/DebugRuler'
import Footer from '../components/Footer'
import EveryBody from '../sections/EveryBody'
import Library from '../sections/Library'
import Plugins from '../sections/Plugins'
import Posable from '../sections/Posable'
import RenderPrompt from '../sections/RenderPrompt'
import Positioning from '../sections/Positioning'
import SystemFlow from '../sections/SystemFlow'
import Values from '../sections/Values'
import Closing from '../sections/Closing'
import '../sections/sections.css'

export default function Home() {
  return (
    <>
      <Nav />
      <main>
        <Opening />
        <Story />
        <Library />
        <EveryBody />
        <Posable />
        <Plugins />
        <RenderPrompt />
        <SystemFlow />
        <Positioning />
        <Values />
        <Closing />
      </main>
      <Footer />
      <DebugRuler />
    </>
  )
}
