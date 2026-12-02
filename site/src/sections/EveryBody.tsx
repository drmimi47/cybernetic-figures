import Reveal from '../components/Reveal'
import AccessPlan from './AccessPlan'
import Lineup from './Lineup'

export default function EveryBody() {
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
          <Lineup />
        </Reveal>
        <Reveal className="split">
          <div className="split__copy">
            <h3 className="h3">
              Where a wheelchair can't go.
              <span className="soft"> The plan offers every room to both.</span>
            </h3>
          </div>
          <AccessPlan />
        </Reveal>
      </div>
    </section>
  )
}
