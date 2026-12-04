import Reveal from '../components/Reveal'
import AccessPlan from './AccessPlan'
import AccessPlanPrevious from './AccessPlanPrevious'
import { everyBodyVariant } from './everyBodyVariant'
import Lineup from './Lineup'
import LineupPrevious from './LineupPrevious'

/** Chapter 12: the five bodies at their real sizes, then where a wheelchair can't go. Two versions of its lineup and
 *  plan, one switch (`everyBodyVariant.ts`: `EVERY_BODY`, or `?everybody=previous` / `?everybody=new`). */
export default function EveryBody() {
  const previous = everyBodyVariant() === 'previous'
  const Bodies = previous ? LineupPrevious : Lineup
  const Plan = previous ? AccessPlanPrevious : AccessPlan
  return (
    <section className="section" id="every-body" data-label="Every body" aria-labelledby="every-body-title">
      <div className="wrap">
        <Reveal className="section__head">
          <h2 className="h1" id="every-body-title">
            Every body, at its real size.
            <span className="soft"> Not one default adult.</span>
          </h2>
        </Reveal>
        <Reveal className="panel panel--lineup">
          <Bodies />
        </Reveal>
        <Reveal className="split">
          <div className="split__copy">
            <h3 className="h3">
              Where a wheelchair can't go.
              <span className="soft"> The plan offers every room to both.</span>
            </h3>
          </div>
          <Plan />
        </Reveal>
      </div>
    </section>
  )
}
