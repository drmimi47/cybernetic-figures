import { useState, type CSSProperties } from 'react'
import { NAME } from '../brand'
import Mark from '../components/Mark'
import Reveal from '../components/Reveal'
import { anchorOf } from '../pages/order'
import { HOSTS_COPY, type Host } from './hostsCopy'
import './hosts.css'

/** Where it works: the tools the product runs inside, read from the System diagram (hostsCopy.ts, flow/graph.ts), and
 *  its own app in the browser. A calm "works with" row, after the logo strips of product sites (Linear, Rayon,
 *  Snaptrude): four small cards, each a tool's own logo and its name, and the product's own mark for the app in the
 *  browser, set apart by a deeper ground. Still: nothing moves on a pointer, nothing to click. The logos are drawn in
 *  greys (--hosts-logo-filter) until the page takes its colour. A tool whose logo file is not in yet shows its name
 *  in the page's type at the logo's size, and so does one whose file will not load: never a broken image. */

function Card({ host, index }: { host: Host; index: number }) {
  // a logo file that will not load gives way to the name, as one not in yet does
  const [failed, setFailed] = useState(false)
  const shown = !!host.logo && !!host.logoReady && !failed
  // the name under the logo, but for a wordmark logo that reads it already; a name set in the logo's place needs no second
  const caption = host.home || (shown && !host.wordmark)
  return (
    <li className={`host${host.home ? ' host--home' : ''}`} style={{ '--i': index } as CSSProperties}>
      <span className="host__logo">
        {host.home ? (
          // the product's own lockup, as the nav sets it (mark and name), so it reads as a logo beside the others
          <span className="host__lockup">
            <Mark size={30} />
            <span className="host__brand">{NAME}</span>
          </span>
        ) : shown ? (
          <img className={`host__img${host.light ? ' host__img--light' : ''}`} src={host.logo} alt={host.name} decoding="async" onError={() => setFailed(true)} />
        ) : (
          <span className="host__word">{host.name}</span>
        )}
      </span>
      {caption && (
        // the logo's alt text already names a tool, so its caption is not read twice
        <span className="host__name" aria-hidden={host.home ? undefined : true}>
          {host.name}
        </span>
      )}
    </li>
  )
}

export default function Hosts() {
  return (
    <section className="section hosts" {...anchorOf('hosts')} aria-labelledby="hosts-title">
      <div className="wrap">
        <Reveal className="section__head">
          {/* the section's one line, its name for a screen reader (no display title since 2026-12-09) */}
          <p className="lead section__lead" id="hosts-title">
            {HOSTS_COPY.lead}
          </p>
        </Reveal>
        <Reveal as="ul" className="hosts__row" threshold={0.3}>
          {HOSTS_COPY.hosts.map((h, i) => (
            <Card key={h.id} host={h} index={i} />
          ))}
        </Reveal>
      </div>
    </section>
  )
}
