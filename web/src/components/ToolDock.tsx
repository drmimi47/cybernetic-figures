import type { Tool } from '../tools'
import { MeasureIcon, PaintIcon, SelectIcon, TrashIcon } from './icons'

/** The canvas's tools, in a dock at the bottom centre (ADR 0099, 0100), as in Figma: Select, Measure, Copy
 *  pose and Delete, always shown, each dimmed (disabled) where it does not apply (ADR 0103). A tool button
 *  switches its tool on, and again back to Select; Delete acts on the selected seeds (`count`). Copy pose
 *  applies with one mannequin selected (`paintable`, ADR 0097). */
export function ToolDock(p: {
  tool: Tool
  onTool: (t: Tool) => void
  count: number
  paintable: boolean
  onDelete: () => void
}) {
  const toggle = (t: Tool) => p.onTool(p.tool === t ? 'select' : t)
  const tool = (t: Tool) => ({
    className: p.tool === t ? 'on' : '',
    'aria-pressed': p.tool === t,
    onClick: () => toggle(t),
  })
  return (
    <div className="tool-dock" role="toolbar" aria-label="Tools" onPointerDown={(e) => e.stopPropagation()}>
      <button
        {...tool('select')}
        title="Select: click a seed or element, or drag a box round seeds (V)"
        aria-label="Select"
      >
        <SelectIcon />
      </button>
      <button
        {...tool('measure')}
        title="Measure: click two points for the dimension between them, or drag from one to the other; it snaps to the walls' outline, corners first. Esc clears it (R)"
        aria-label="Measure"
      >
        <MeasureIcon />
      </button>
      <button
        {...tool('paint')}
        disabled={!p.paintable}
        title={
          p.paintable
            ? "Copy pose: then click other seeds to give them this one's pose (a plain seed becomes this participant too); Esc, or a click on empty floor, stops"
            : 'Copy pose: select one mannequin to copy its pose'
        }
        aria-label="Copy pose"
      >
        <PaintIcon />
      </button>
      <button
        onClick={p.onDelete}
        disabled={!p.count}
        title={
          p.count
            ? `Delete the ${p.count > 1 ? `${p.count} selected seeds` : 'selected seed'} (Delete)`
            : 'Delete: select seeds to delete them'
        }
        aria-label="Delete"
      >
        <TrashIcon />
      </button>
    </div>
  )
}
