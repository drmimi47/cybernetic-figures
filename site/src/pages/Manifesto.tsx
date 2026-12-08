import { useEffect, useRef } from 'react'
import Nav, { link } from '../components/Nav'
import Footer from '../components/Footer'
import Reveal from '../components/Reveal'
import LookingFigure from '../components/LookingFigure'
import { NAME, THESIS, YEAR } from '../brand'
import { VALUES } from '../sections/Values'
import '../sections/sections.css'
import './manifesto.css'

/** What each value means, in a sentence. */
const VALUE_LINES: Record<string, string> = {
  Specific: 'The figures come from this project: its brief, its people, its rooms.',
  Perceiving: 'A figure is worth drawing when it can tell you something about the space it stands in.',
  'Every body': 'Children, older people and people using mobility aids are drawn at their own sizes, from the start.',
  Explained: 'Every number says where it came from, and every placement can be traced to the drawing.',
  Drawing: 'The figures serve plans and sections first. The picture comes after the drawing, not instead of it.',
}

export default function Manifesto() {
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    document.title = `Manifesto · ${NAME}`
    let raf = 0
    const tick = () => {
      raf = requestAnimationFrame(tick)
      const max = document.documentElement.scrollHeight - window.innerHeight
      const k = max > 0 ? Math.min(1, window.scrollY / max) : 0
      if (bar.current) bar.current.style.transform = `scaleX(${k.toFixed(4)})`
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      document.title = NAME
    }
  }, [])

  return (
    <>
      <Nav solid />
      <div className="readbar" aria-hidden="true">
        <div className="readbar__fill" ref={bar} />
      </div>
      <main className="mf">
        <header className="mf__card">
          <div className="mf__card-inner">
            <h1 className="mf__title">
              Cybernetic <em>Figures</em>
            </h1>
            <p className="mf__sub">Perceptants in an architecture of intention</p>
            <LookingFigure className="mf__card-art" />
          </div>
        </header>

        <div className="mf__meta label">
          <span>{NAME}</span>
          <span>{YEAR}</span>
          <span>About 9 minutes</span>
        </div>

        <article className="mf__body">
          <p className="mf__lede">
            Entourage is the most generic thing in a specific drawing. An architect spends months on the thickness of a
            wall and the height of a sill, then fills the rooms with people taken from a folder. The same people stand
            in every project. They are mostly one body, in one pose, looking at nothing.
          </p>
          <p>
            This is a proposal to take those people seriously: to make the figures in a drawing belong to the project,
            to give each one a real size and a point of view, and to let them report back what they can see. Not as
            decoration added at the end, but as instruments the designer can ask questions with.
          </p>

          <Section title="The people nobody designs" plate={<PlateSame />} caption="Fig. 1. The same figure, in every project.">
            <p>
              Look at any set of plans, sections or renderings and count. Most of what moves in them is people. They are
              the part of the drawing that the client reads first, the part that says who a room is for and what
              happens there. And they are the one part that nobody designs.
            </p>
            <p>
              Instead they are collected: cut-outs, blocks, a library that came with the software or the office
              template. They are chosen late, placed by hand, and rarely changed when the plan changes. When we asked
              twenty designers how long this takes, thirteen said more than half an hour for every drawing. That time is
              spent on the least specific thing on the sheet.
            </p>
            <Pull>The most read part of a drawing is the only part nobody designs.</Pull>
            <p>
              The cost is not only time. A figure placed by hand says what its author assumed, not what the drawing
              allows. It can stand in a corridor too narrow for it, sit at a desk it could not reach, or face a window
              it could not see out of. Nobody checks, because the figure was never meant to be checked.
            </p>
          </Section>

          <Section title="From symbol to perceiver" plate={<PlateUmwelt />} caption="Fig. 2. One counter, three eye heights. Only from 1.57 m does the floor behind it come into view.">
            <p>
              Jakob von Uexküll described every animal as living inside its own Umwelt: a world made of what that
              creature can perceive and act on. The same meadow is a different place for a tick, a dog and a person.
              None of them is wrong. Each one is the meadow as that body meets it.
            </p>
            <p>
              A figure in a drawing can work the same way. Give it a height, a width and an eye height, put it where
              the plan lets a body stand, and it can say what it sees from there: how far, how much of the room, which
              doors and windows. The figure stops being a symbol for a person and becomes a small model of one person's
              world.
            </p>
            <p>
              This is what we mean by a perceptant: a figure that perceives. It does not guess what someone would do.
              It measures what someone could see.
            </p>
          </Section>

          <Section title="Drawings that look back" plate={<PlateLoop />} caption="Fig. 3. The loop: the designer draws, the figures report, the designer redraws.">
            <p>
              Second-order cybernetics, in Heinz von Foerster's phrase, is the cybernetics of observing systems: the
              observer is part of what is observed. In 1969 Gordon Pask argued that architecture is relevant to
              cybernetics because buildings and their inhabitants form such systems. A building is not finished when it
              is drawn; it is in a conversation with the people in it.
            </p>
            <p>
              The design drawing can join that conversation early. When the figures in a plan report what they see, the
              drawing answers the designer back. Move a desk and the nurse at it sees more of the corridor, or less.
              Take out a wall and a patient's way to the day room comes into view. The question is asked in the
              drawing, and the answer comes back before the change is built.
            </p>
            <Pull>A drawing that answers back is a different tool from a drawing that only shows.</Pull>
            <p>
              The point is not to automate design. It is to close a loop that is usually left open until the building
              is occupied, when it is too late to change.
            </p>
          </Section>

          <Section title="Every body, not the default body" plate={<PlateBodies />} caption="Fig. 4. Eye heights, from the prototype's body set: 1.17 m to 1.57 m.">
            <p>
              Beatriz Colomina and Mark Wigley argue that design has always been about designing the human: every
              object and room carries an idea of who will use it. Architecture's reference figures make that idea
              visible. Le Corbusier's Modulor is a man 1.83 metres tall. The standard handbooks are full of adults of
              average height, walking.
            </p>
            <p>
              When the default body is the only body in the drawing, every other body is designed out without anyone
              deciding it. A child sees a reception desk as a wall. A wheelchair user meets a door swing that a walking
              adult never notices. In one apartment we tested, a wheelchair user could reach less than half of the floor
              a walking adult reaches; the plan offered every room to both.
            </p>
            <p>
              Figures at their real sizes make that difference visible in the drawing, where it can still be changed.
              Not as an accessibility check at the end, but as people who are in the room from the first sketch.
            </p>
          </Section>

          <Section title="Figures that say only what the drawing supports">
            <p>
              Bill Hillier and Julienne Hanson showed that a plan's configuration can be measured: how spaces connect,
              how deep they lie, what can be seen from where. Those measures say a great deal about how a building will
              be used, and they say it without inventing anyone's intentions.
            </p>
            <p>
              That is the discipline these figures keep. They are placed where the plan supports a body. They are posed
              by what is around them: a desk, a bench, a bed. What they report is measured from the geometry and always
              comes with its number. They do not decide who belongs where, and they do not guess what people want. A
              figure's appearance comes from the brief, in the designer's words, never from assumptions about who would
              stand in that spot.
            </p>
            <Pull>Explained, not automatic. Every figure can show its working.</Pull>
          </Section>

          <section className="mf__values" aria-labelledby="mf-values">
            <h2 className="mf__h2" id="mf-values">
              What we value
            </h2>
            <ol>
              {VALUES.map(([a, b]) => (
                <li key={a}>
                  <p className="mf__value">
                    {a} <span className="values__over">over</span> <span className="mf__value-b">{b}.</span>
                  </p>
                  <p className="mf__value-line">{VALUE_LINES[a]}</p>
                </li>
              ))}
            </ol>
          </section>

          <Reveal as="section" className="mf__close">
            <LookingFigure className="mf__close-fig" type="child" glow={1} heading={0} />
            <h2 className="mf__question">Who is this space for, and what can they see?</h2>
            <div className="mf__actions">
              {/* the story's first chapter it plays, and the library, where Every body is since 2026-12-07 (until then the
                  story's problem and Every body's own section) */}
              <a className="btn btn--accent" href="/#read" onClick={link('/#read')}>
                See it work <span aria-hidden="true">→</span>
              </a>
              <a className="btn btn--ghost" href="/#library" onClick={link('/#library')}>
                Every body
              </a>
            </div>
          </Reveal>

          <section className="mf__sources" aria-labelledby="mf-sources">
            <h2 className="label" id="mf-sources">
              Sources
            </h2>
            <ol>
              <li>Jakob von Uexküll, A Foray into the Worlds of Animals and Humans (1934).</li>
              <li>Heinz von Foerster, Observing Systems (1981).</li>
              <li>Gordon Pask, “The Architectural Relevance of Cybernetics,” Architectural Design, September 1969.</li>
              <li>Beatriz Colomina and Mark Wigley, are we human? notes on an archaeology of design (2016).</li>
              <li>Le Corbusier, The Modulor (1950).</li>
              <li>Bill Hillier and Julienne Hanson, The Social Logic of Space (1984).</li>
              <li>
                The survey of twenty designers, the eye heights and the apartment measure come from the thesis{' '}
                <em>{THESIS}</em> and its prototype. Apartment from Swiss Dwellings v3.0.0 (Archilyse AG, CC BY 4.0).
              </li>
            </ol>
          </section>
        </article>
      </main>
      <Footer />
    </>
  )
}

function Section(props: { title: string; children: React.ReactNode; plate?: React.ReactNode; caption?: string }) {
  return (
    <section className="mf__section">
      <Reveal className="mf__head" threshold={0.4}>
        <h2 className="mf__h2">{props.title}</h2>
      </Reveal>
      {props.children}
      {props.plate ? <Plate caption={props.caption ?? ''}>{props.plate}</Plate> : null}
    </section>
  )
}

function Pull({ children }: { children: React.ReactNode }) {
  return (
    <Reveal as="blockquote" className="mf__pull" threshold={0.5}>
      {children}
    </Reveal>
  )
}

function Plate({ children, caption }: { children: React.ReactNode; caption: string }) {
  return (
    <Reveal as="figure" className="mf__plate" threshold={0.3}>
      {children}
      <figcaption className="label">{caption}</figcaption>
    </Reveal>
  )
}

// ---- plates: drawn in the plan's own language ----------------------------------------------------------------

const LINE = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

function PlateSame() {
  // one silhouette, repeated across three different buildings
  const fig = (x: number) => (
    <g transform={`translate(${x} 0)`} fill="currentColor">
      <circle cx="0" cy="40" r="6" />
      <path d="M-9 98 L-7 68 C-7 57 -4 52 0 52 C4 52 7 57 7 68 L9 98 L3 98 L0 80 L-3 98 Z" />
    </g>
  )
  return (
    <svg viewBox="0 0 480 110" aria-hidden="true">
      <path {...LINE} d="M10 100 H150 M10 100 V20 H150 V100 M10 60 H40" opacity="0.4" />
      <path {...LINE} d="M170 100 H310 M170 100 L240 30 L310 100 M200 100 V70 H220 V100" opacity="0.4" />
      <path {...LINE} d="M330 100 H470 M330 100 V50 Q400 0 470 50 V100" opacity="0.4" />
      {fig(100)}
      {fig(262)}
      {fig(420)}
    </svg>
  )
}

/** A section: one counter, three eye heights, and the sight line from each that grazes the counter's top. Only
 *  the highest eye brings the floor behind it into view. Drawn to scale (1 m = 60 px). */
function PlateUmwelt() {
  const M = 60
  const floor = 186
  const eyeX = 74
  const counter = { x0: 200, x1: 230, h: 0.9 }
  const wall = 466
  const top = floor - counter.h * M
  // label, eye height, the one that sees, the label's nudge (px) so close labels don't collide
  const eyes: [string, number, boolean, number][] = [
    ['1.57 m', 1.57, true, 0],
    ['1.23 m', 1.23, false, -4],
    ['1.17 m', 1.17, false, 8],
  ]
  // where each sight line, grazing the counter's far top corner, lands: the floor, or the back wall
  const ray = (e: number) => {
    const ey = floor - e * M
    const slope = (top - ey) / (counter.x1 - eyeX)
    const floorX = eyeX + (floor - ey) / slope
    return floorX <= wall ? { x: floorX, y: floor, ey } : { x: wall, y: ey + slope * (wall - eyeX), ey }
  }
  const adult = ray(1.57)
  return (
    <svg viewBox="0 0 480 214" aria-hidden="true">
      {/* the floor the highest eye sees behind the counter */}
      <rect x={adult.x} y={floor - 4} width={wall - adult.x} height="4" fill="var(--accent)" />
      <path {...LINE} strokeWidth="2" d={`M40 ${floor} H${wall} V40`} />
      <rect x={counter.x0} y={top} width={counter.x1 - counter.x0} height={floor - top} fill="currentColor" opacity="0.85" />
      {eyes.map(([label, e, lit, nudge]) => {
        const r = ray(e)
        return (
          <g key={label}>
            <path {...LINE} d={`M${eyeX} ${r.ey} L${r.x} ${r.y}`} stroke={lit ? 'var(--accent)' : 'currentColor'} strokeDasharray={lit ? undefined : '3 4'} opacity={lit ? 1 : 0.5} />
            <circle cx={eyeX} cy={r.ey} r="3.2" fill={lit ? 'var(--accent)' : 'currentColor'} />
            <text x={eyeX - 8} y={r.ey + 3 + nudge} className={`mf__plate-t${lit ? ' mf__plate-t--accent' : ''}`} textAnchor="end">
              {label}
            </text>
          </g>
        )
      })}
      <text x={(counter.x0 + counter.x1) / 2} y={floor + 18} className="mf__plate-t" textAnchor="middle">
        counter 0.90 m
      </text>
      <text x={(adult.x + wall) / 2} y={floor + 18} className="mf__plate-t mf__plate-t--accent" textAnchor="middle">
        seen
      </text>
    </svg>
  )
}

function PlateLoop() {
  return (
    <svg viewBox="0 0 480 212" aria-hidden="true">
      <g className="mf__loop">
        <path {...LINE} d="M150 66 C 200 22, 280 22, 330 66" markerEnd="url(#mf-arrow)" />
        <path {...LINE} d="M330 146 C 280 190, 200 190, 150 146" markerEnd="url(#mf-arrow)" stroke="var(--accent)" />
      </g>
      <defs>
        <marker id="mf-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 Z" fill="currentColor" />
        </marker>
      </defs>
      <text x="100" y="112" className="mf__plate-h" textAnchor="middle">
        Designer
      </text>
      <text x="380" y="112" className="mf__plate-h" textAnchor="middle">
        Drawing
      </text>
      <text x="240" y="16" className="mf__plate-t" textAnchor="middle">
        draws, revises
      </text>
      <text x="240" y="206" className="mf__plate-t mf__plate-t--accent" textAnchor="middle">
        figures report what they see
      </text>
    </svg>
  )
}

function PlateBodies() {
  // the five bodies at scale (1 m = 60 px), with each eye height drawn
  const floor = 170
  const bodies: [string, number, number][] = [
    ['Child', 1.27, 1.17],
    ['Teen', 1.63, 1.52],
    ['Adult', 1.68, 1.57],
    ['Older', 1.63, 1.52],
    ['Seated', 1.33, 1.23],
  ]
  return (
    <svg viewBox="0 0 480 200" aria-hidden="true">
      <path {...LINE} d={`M20 ${floor} H460`} />
      {bodies.map(([name, h, eye], i) => {
        const x = 64 + i * 88
        const top = floor - h * 60
        const ey = floor - eye * 60
        return (
          <g key={name}>
            <rect x={x - 9} y={top + 13} width="18" height={floor - top - 13} rx="8" fill="currentColor" opacity="0.18" />
            <circle cx={x} cy={top + 7} r="7" fill="currentColor" opacity="0.55" />
            <path {...LINE} d={`M${x - 30} ${ey} H${x + 30}`} strokeDasharray="3 3" stroke="var(--accent)" />
            <text x={x} y={top - 8} className="mf__plate-t mf__plate-t--accent" textAnchor="middle">
              {eye.toFixed(2)} m
            </text>
            <text x={x} y={floor + 18} className="mf__plate-t" textAnchor="middle">
              {name}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
