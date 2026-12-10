import Reveal from '../components/Reveal'
import { anchorOf } from '../pages/order'
import LookingGroup, { type Looker } from '../components/LookingGroup'
import { to } from '../components/Nav'
import { PILOT, PILOT_HREF } from '../brand'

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
    <section className="section closing" {...anchorOf('closing')} aria-labelledby="closing-title">
      <div className="wrap">
        <Reveal>
          <h2 className="closing__q" id="closing-title">
            {/* the author's line since 2026-12-09 (until then "Who is this space for, and what can they see?"), its
                "Every body" in the serif's own italic, ending on a full stop as every titled sentence on the page does */}
            <em>Every body</em> over the default body.
          </h2>
          <div className="closing__actions">
            {/* the one call to action (brand.ts); "Read the manifesto" stood beside it until the manifesto page went
                (2026-12-10) */}
            <a className="btn btn--accent" {...to(PILOT_HREF)}>
              {PILOT}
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
