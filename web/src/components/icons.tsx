// Line icons in currentColor: 14 px row and panel buttons (1.1 px line), 16 px tools (the tool dock, ADR
// 0099), sidebar and Roll buttons (1.2 px).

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

/** An arrow pointer: Select (the tool dock, ADR 0099). */
export function SelectIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path d="M4 2.5v10.2l2.9-2.7 1.9 4.3 1.8-.8-1.9-4.2h3.9z" {...LINE} strokeLinejoin="round" />
    </svg>
  )
}

/** A paint roller: Copy pose, the tool dock's format painter (ADR 0097, 0099). */
export function PaintIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path d="M3 2.5h8v3H3z M11 4h1.8v3.4H7.5v2.1 M6.6 9.5h1.8v4H6.6z" {...LINE} />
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

/** House: the Home page (sidebar). */
export function HomeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path d="M2.5 7.2L8 2.6l5.5 4.6M4 6v7.4h3V10h2v3.4h3V6" {...LINE} />
    </svg>
  )
}

/** Stacked sheets: Build, the pipeline from plan to figures (sidebar). */
export function BuildIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path d="M8 2.5l5.5 2.8L8 8.1 2.5 5.3z" {...LINE} />
      <path d="M2.5 8l5.5 2.8L13.5 8M2.5 10.7l5.5 2.8 5.5-2.8" {...LINE} />
    </svg>
  )
}

/** Life ring: Support (sidebar). */
export function SupportIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <circle cx="8" cy="8" r="5.6" {...LINE} />
      <circle cx="8" cy="8" r="2.4" {...LINE} />
      <path d="M4 4l2.3 2.3M12 4L9.7 6.3M4 12l2.3-2.3M12 12L9.7 9.7" {...LINE} />
    </svg>
  )
}

/** Bar with an arrow away from it: collapse the sidebar (`open`: the arrow points out, to expand it). */
export function SidebarIcon({ open = false }: { open?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path d={open ? 'M13 3v10M3 8h7.5M8 5.5L10.5 8 8 10.5' : 'M3 3v10M13 8H5.5M8 5.5L5.5 8 8 10.5'} {...LINE} />
    </svg>
  )
}

/** Angle brackets: code. */
export function CodeIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d="M4.5 4L1.5 7l3 3M9.5 4l3 3-3 3" {...LINE} strokeWidth={1.1} />
    </svg>
  )
}

/** Two overlapping sheets: copy. */
export function CopyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <rect x="4.5" y="4.5" width="7.5" height="7.5" rx="1.3" {...LINE} strokeWidth={1.1} />
      <path
        d="M9.5 4.5V3.3A1.3 1.3 0 0 0 8.2 2H3.3A1.3 1.3 0 0 0 2 3.3v4.9a1.3 1.3 0 0 0 1.3 1.3h1.2"
        {...LINE}
        strokeWidth={1.1}
      />
    </svg>
  )
}

/** Arrow down onto a tray: download. */
export function DownloadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d="M7 2v7M4.2 6.4L7 9.2l2.8-2.8M2.2 11.8h9.6" {...LINE} strokeWidth={1.1} />
    </svg>
  )
}

/** Plus: add a step. */
export function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d="M7 3v8M3 7h8" {...LINE} strokeWidth={1.2} />
    </svg>
  )
}

/** Tick: a step done. */
export function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d="M3.2 7.3l2.4 2.4 5.2-5.2" {...LINE} strokeWidth={1.4} />
    </svg>
  )
}

/** Play: the live demo (ADR 0115). */
export function PlayIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
      <path d="M4 2.6v6.8L9.4 6z" fill="currentColor" />
    </svg>
  )
}

/** Chevron to the right. */
export function ChevronIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d="M5.5 3.5L9 7l-3.5 3.5" {...LINE} strokeWidth={1.1} />
    </svg>
  )
}
