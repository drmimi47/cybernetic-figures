import Reveal from '../components/Reveal'
import LookingGroup, { type Looker } from '../components/LookingGroup'
import { link } from '../components/Nav'

/** The five bodies of Every body, gathered loosely, each turned a little its own way. */
const GROUP: Looker[] = [
  { type: 'elderly', x: -2.3, heading: 0.22 },
  { type: 'child', x: -1.2, heading: 0.1 },
  { type: 'adult', x: -0.15, heading: -0.05 },
  { type: 'wheelchair', x: 1.05, heading: -0.18 },
  { type: 'teen', x: 2.25, heading: -0.3 },
]

export default function Closing() {
  return (
    <section className="closing" id="closing" data-label="The question" aria-labelledby="closing-title">
      <div className="wrap">
        <Reveal>
          <h2 className="closing__q" id="closing-title">
            Who is this space for,
            <span className="soft"> and what can they see?</span>
          </h2>
          <div className="closing__actions">
            <a className="btn btn--accent" href="/#problem" onClick={link('/#problem')}>
              Watch it again <span aria-hidden="true">↺</span>
            </a>
            <a className="btn btn--ghost" href="/manifesto" onClick={link('/manifesto')}>
              Read the manifesto
            </a>
          </div>
        </Reveal>
        <Reveal className="closing__group">
          <LookingGroup figures={GROUP} glowNearest />
        </Reveal>
      </div>
    </section>
  )
}
