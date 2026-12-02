import StoryNext from '../story/StoryNext'
import Nav from '../components/Nav'
import Pill from '../components/Pill'
import Footer from '../components/Footer'
import EveryBody from '../sections/EveryBody'
import Plugins from '../sections/Plugins'
import RenderPrompt from '../sections/RenderPrompt'
import Positioning from '../sections/Positioning'
import Values from '../sections/Values'
import Closing from '../sections/Closing'
import '../sections/sections.css'

/** The home page with its story in another order, to try out (/next): the same sections after it. */
export default function HomeNext() {
  return (
    <>
      <Nav />
      <main>
        <StoryNext />
        <EveryBody />
        <Plugins />
        <RenderPrompt />
        <Positioning />
        <Values />
        <Closing />
      </main>
      <Footer />
      <Pill />
    </>
  )
}
