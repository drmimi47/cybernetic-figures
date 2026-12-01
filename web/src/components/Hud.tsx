import { useState, type ReactNode } from 'react'

interface Props {
  title: string
  /** Short readout right of the title (counts, coordinates), set in mono. */
  aside?: ReactNode
  className?: string
  /** Open when first drawn (default); false: drawn collapsed, opened by its head. */
  defaultOpen?: boolean
  children: ReactNode
}

/** A collapsible translucent card: a section of a step's panel (ADR 0076). Collapsing hides the body
 *  (state inside is kept). */
export function Hud({ title, aside, className, defaultOpen = true, children }: Props) {
  const [open, setOpen] = useState(defaultOpen)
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
