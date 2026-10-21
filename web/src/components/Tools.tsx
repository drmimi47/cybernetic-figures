import type { ReactNode } from 'react'
import { FitIcon, MeasureIcon, MoveIcon, PanIcon, SelectIcon, ZoomIcon } from './icons'

/** What a left-button drag on the plan does (ADR 0048, 0064). Select is the default; Space held pans
 *  whatever the tool. Measure draws a dimension between two points (ADR 0075). */
export type Tool = 'select' | 'move' | 'pan' | 'zoom' | 'measure'

const TOOLS: { tool: Tool; label: string; key: string; title: string; icon: ReactNode }[] = [
  {
    tool: 'select',
    label: 'Select',
    key: 'V',
    title: 'Select: click a seed, drag a box around several (Shift / Ctrl adds)',
    icon: <SelectIcon />,
  },
  {
    tool: 'move',
    label: 'Move',
    key: 'M',
    title:
      'Move: drag a seed or mannequin as a whole (the selected ones together); its body circle keeps it off walls and on the walkable floor',
    icon: <MoveIcon />,
  },
  {
    tool: 'pan',
    label: 'Pan',
    key: 'H',
    title: 'Pan: drag to move the plan (or hold Space and drag with any tool)',
    icon: <PanIcon />,
  },
  {
    tool: 'zoom',
    label: 'Zoom',
    key: 'Z',
    title: 'Zoom: drag up or right to zoom in, down or left to zoom out; click zooms in, Alt-click out',
    icon: <ZoomIcon />,
  },
]
const MEASURE = {
  tool: 'measure' as const,
  label: 'Measure',
  key: 'R',
  title:
    "Measure: click two points for the dimension between them, or drag from one to the other; it snaps to the walls' outline, corners first. Esc clears it",
  icon: <MeasureIcon />,
}

/** Bottom toolbar, one row of buttons: Select, Move, Pan and Zoom (what a drag on the plan does, as in
 *  Figma / Miro), Fit, Measure. */
export function Tools({ tool, onTool, onFit }: { tool: Tool; onTool: (t: Tool) => void; onFit: () => void }) {
  const button = (t: (typeof TOOLS)[number]) => (
    <button
      key={t.tool}
      aria-pressed={tool === t.tool}
      aria-label={t.label}
      title={`${t.title} (${t.key})`}
      className={`icon-btn${tool === t.tool ? ' on' : ''}`}
      onClick={() => onTool(t.tool === tool && t.tool !== 'select' ? 'select' : t.tool)}
    >
      {t.icon}
    </button>
  )
  return (
    <nav className="dock tools" aria-label="View tools">
      <div className="dock-group tool-group">
        {TOOLS.map(button)}
        <button className="icon-btn" onClick={onFit} aria-label="Fit" title="Fit the plan to the screen (Shift + 1)">
          <FitIcon />
        </button>
        {button(MEASURE)}
      </div>
    </nav>
  )
}
