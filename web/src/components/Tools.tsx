/** What a left-button drag on the plan does (ADR 0048). Select is the default; Space held pans whatever
 *  the tool. Measure is a placeholder. */
export type Tool = 'select' | 'pan' | 'zoom' | 'measure'

// tool buttons: [tool, label, key, tooltip]
const TOOLS: [Tool, string, string, string][] = [
  ['select', 'Select', 'V', 'Select: click a seed, drag a box around several (Shift / Ctrl adds)'],
  ['pan', 'Pan', 'H', 'Pan: drag to move the plan (or hold Space and drag with any tool)'],
  ['zoom', 'Zoom', 'Z', 'Zoom: drag up or right to zoom in, down or left to zoom out; click zooms in, Alt-click out'],
]

/** Bottom toolbar, one row of buttons: Select, Pan and Zoom (what a drag on the plan does, as in Figma /
 *  Miro), Fit, Measure. */
export function Tools({ tool, onTool, onFit }: { tool: Tool; onTool: (t: Tool) => void; onFit: () => void }) {
  return (
    <nav className="dock tools" aria-label="View tools">
      <div className="dock-group tool-group">
        {TOOLS.map(([t, label, key, title]) => (
          <button
            key={t} aria-pressed={tool === t} aria-label={label} title={`${title} (${key})`}
            className={`icon-btn${tool === t ? ' on' : ''}`} onClick={() => onTool(t === tool && t !== 'select' ? 'select' : t)}
          >
            {t === 'select' ? <SelectIcon /> : t === 'pan' ? <PanIcon /> : <ZoomIcon />}
          </button>
        ))}
        <button className="icon-btn" onClick={onFit} aria-label="Fit" title="Fit the plan to the screen (Shift + 1)"><FitIcon /></button>
        <button className="icon-btn" disabled aria-label="Measure" title="Measure: coming soon"><MeasureIcon /></button>
      </div>
    </nav>
  )
}

// icons: 16 px, in the 1.2 px line of the dice (People.tsx)
const LINE = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

/** Four frame corners: fit the plan in the frame. */
function FitIcon() {
  return <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" {...LINE} /></svg>
}

/** Arrow pointer: the default select tool. */
function SelectIcon() {
  return <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M4 2.5l8.5 5.2-3.9.8-1.9 3.9z" {...LINE} /></svg>
}

/** Four-way arrows: move the plan. */
function PanIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path d="M8 2v12M2 8h12M6.3 3.7L8 2l1.7 1.7M6.3 12.3L8 14l1.7-1.7M3.7 6.3L2 8l1.7 1.7M12.3 6.3L14 8l-1.7 1.7" {...LINE} />
    </svg>
  )
}

/** Magnifier with a plus. */
function ZoomIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <circle cx="7" cy="7" r="4.5" {...LINE} />
      <path d="M10.3 10.3L13.8 13.8M5 7h4M7 5v4" {...LINE} />
    </svg>
  )
}

/** Ruler on the diagonal, with ticks. */
function MeasureIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path d="M2.3 10.6l8.3-8.3 3.1 3.1-8.3 8.3z M5.1 7.8l1.4 1.4M7 5.9l1 1M8.9 4l1.4 1.4" {...LINE} />
    </svg>
  )
}
