import { useState, type ReactNode } from 'react'

interface Props {
  title: string
  /** Short readout right of the title (counts, coordinates), set in mono. */
  aside?: ReactNode
  className?: string
  children: ReactNode
}

/** Floating translucent card over the canvas. Collapsing hides the body (state inside is kept)
 *  and never moves the canvas underneath. */
export function Hud({ title, aside, className, children }: Props) {
  const [open, setOpen] = useState(true)
  return (
    <section className={`hud${open ? '' : ' collapsed'}${className ? ` ${className}` : ''}`}>
      <button
        className="hud-head"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        title={open ? 'Collapse' : 'Expand'}
      >
        <span className="hud-title">{title}</span>
        {aside != null && <span className="hud-aside mono">{aside}</span>}
        <span className="hud-chev" aria-hidden>
          {open ? '−' : '+'}
        </span>
      </button>
      <div className="hud-body" hidden={!open}>
        {children}
      </div>
    </section>
  )
}
