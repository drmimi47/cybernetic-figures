// Line icons in currentColor: 14 px row buttons (1.1 px line), 16 px dock and toolbar buttons (1.2 px).

const LINE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

/** Eye, struck through when hidden (a seed, or a heatmap layer). */
export function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path
        d="M1.2 7C2.6 4.4 4.6 3 7 3s4.4 1.4 5.8 4C11.4 9.6 9.4 11 7 11S2.6 9.6 1.2 7z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <circle cx="7" cy="7" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.1" />
      {off && <path d="M2.5 11.5l9-9" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />}
    </svg>
  )
}

/** Bin. */
export function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path
        d="M2.5 3.8h9M5.6 3.8V2.5h2.8v1.3M3.7 3.8l.6 7.7h5.4l.6-7.7M5.9 6v3.6M8.1 6v3.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Five-pip die. */
export function DiceIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <rect x="2" y="2" width="12" height="12" rx="3" fill="none" stroke="currentColor" strokeWidth="1.2" />
      {[
        [5.3, 5.3],
        [10.7, 5.3],
        [8, 8],
        [5.3, 10.7],
        [10.7, 10.7],
      ].map(([x, y]) => (
        <circle key={`${x},${y}`} cx={x} cy={y} r="1.05" fill="currentColor" />
      ))}
    </svg>
  )
}

/** Arrow curving back to the left: undo. */
export function UndoIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d="M3.5 5.5h5a3 3 0 0 1 0 6H6M5.5 3.5l-2 2 2 2" {...LINE} strokeWidth={1.1} />
    </svg>
  )
}

/** Arrow curving on to the right: redo. */
export function RedoIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d="M10.5 5.5h-5a3 3 0 0 0 0 6H8M8.5 3.5l2 2-2 2" {...LINE} strokeWidth={1.1} />
    </svg>
  )
}

/** Four frame corners: fit the plan in the frame. */
export function FitIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" {...LINE} />
    </svg>
  )
}

/** Arrow pointer: the default select tool. */
export function SelectIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path d="M4 2.5l8.5 5.2-3.9.8-1.9 3.9z" {...LINE} />
    </svg>
  )
}

/** Open hand: move the plan. */
export function PanIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path
        d="M5.4 9.6V3.9a.9.9 0 0 1 1.8 0v3.6V2.9a.9.9 0 0 1 1.8 0v4.6V3.5a.9.9 0 0 1 1.8 0v4.3V5.1a.9.9 0 0 1 1.8 0v4.6c0 2.5-1.8 4.3-4.3 4.3H8c-1.3 0-2.2-.5-3-1.4L2.9 10.2a.9.9 0 0 1 1.3-1.3z"
        {...LINE}
      />
    </svg>
  )
}

/** Four-way arrows: move seeds on the plan. */
export function MoveIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path
        d="M8 2v12M2 8h12M6.3 3.7L8 2l1.7 1.7M6.3 12.3L8 14l1.7-1.7M3.7 6.3L2 8l1.7 1.7M12.3 6.3L14 8l-1.7 1.7"
        {...LINE}
      />
    </svg>
  )
}

/** Magnifier with a plus. */
export function ZoomIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <circle cx="7" cy="7" r="4.5" {...LINE} />
      <path d="M10.3 10.3L13.8 13.8M5 7h4M7 5v4" {...LINE} />
    </svg>
  )
}

/** Ruler on the diagonal, with ticks. */
export function MeasureIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path d="M2.3 10.6l8.3-8.3 3.1 3.1-8.3 8.3z M5.1 7.8l1.4 1.4M7 5.9l1 1M8.9 4l1.4 1.4" {...LINE} />
    </svg>
  )
}
