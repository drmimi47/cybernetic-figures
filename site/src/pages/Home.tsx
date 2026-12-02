import Story from '../story/Story'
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

export default function Home() {
  return (
    <>
      <Nav />
      <main>
        <Story />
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
