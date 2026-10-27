import type { Tool } from '../tools'
import { MeasureIcon } from './icons'

// the canvas bar's − / + zoom by this much (ADR 0076)
const ZOOM_STEP = 1.25

interface Props {
  tool: Tool
  onTool: (t: Tool) => void
  /** The zoom, 1 = the plan fitted to the canvas. */
  zoom: number
  /** − / +: zoom by `f` about the view's centre (f < 1 in). */
  onZoom: (f: number) => void
  /** The % pressed: the plan fitted to the canvas. */
  onFit: () => void
}

/** The canvas bar's ruler (the Measure tool, ADR 0078) and zoom: − / +, and the zoom's % (ADR 0076). */
export function ZoomControls({ tool, onTool, zoom, onZoom, onFit }: Props) {
  return (
    <div className="zoom-ctl">
      <button
        className={`flat-icon ruler${tool === 'measure' ? ' on' : ''}`}
        aria-pressed={tool === 'measure'}
        aria-label="Measure"
        title="Measure: click two points for the dimension between them, or drag from one to the other; it snaps to the walls' outline, corners first. Esc clears it (R)"
        onClick={() => onTool(tool === 'measure' ? 'select' : 'measure')}
      >
        <MeasureIcon />
      </button>
      <span className="zoom-sep" aria-hidden />
      <button className="flat-icon" aria-label="Zoom out" title="Zoom out" onClick={() => onZoom(ZOOM_STEP)}>
        −
      </button>
      <button
        className="zoom-pct mono"
        onClick={onFit}
        title="Zoom, 100% = the plan fitted to the canvas (click to fit, Shift + 1)"
      >
        {Math.round(zoom * 100)}%
      </button>
      <button className="flat-icon" aria-label="Zoom in" title="Zoom in" onClick={() => onZoom(1 / ZOOM_STEP)}>
        +
      </button>
    </div>
  )
}
