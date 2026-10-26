import type { LayerData, LayerSchema } from '../api'
import { combineValues } from '../colormap'
import type { Cell } from './Viewport'

interface Props {
  cell: Cell
  layers: LayerSchema[]
  data: LayerData
  /** Layers visible in the viewport. */
  shown: string[]
  /** Each layer's influence on Populate (ADR 0045). */
  influence: (layer: string) => number
  roomName: string | null
}

const f = (v: number, d = 3) => (Number.isFinite(v) ? v.toFixed(d) : '–')

/** The Cell inspector (Syntax panel, ADR 0076): each layer's value at `cell` and their combined value. App
 *  passes the cell under the cursor, or the last one read while the cursor is off the plan. */
export function Inspector({ cell, layers, data, shown, influence, roomName }: Props) {
  const i = cell.iy * data.grid.nx + cell.ix
  const combined = combineValues(
    layers.map((l) => data.layers[l.name]?.[i] ?? NaN),
    layers.map((l) => influence(l.name)),
  )
  return (
    <div className="inspector">
      <table className="breakdown">
        <tbody>
          <tr className="room">
            <td>Room</td>
            <td>{roomName ?? '–'}</td>
          </tr>
          {layers.map((l) => {
            // a layer in the meta but not (yet) in the data reads as missing, as in the combined value
            const v = data.layers[l.name]?.[i] ?? NaN
            return (
              <tr key={l.name} className={shown.includes(l.name) ? 'current' : ''}>
                <td>{l.label}</td>
                <td className="mono">
                  <Bar v={Number.isFinite(v) ? v : 0} /> {f(v, 2)}
                </td>
              </tr>
            )
          })}
          {layers.length > 1 && (
            <tr
              className="product"
              title="Every layer's mean weighted by its influence, as Generate samples it (ADR 0045)"
            >
              <td>Combined</td>
              <td className="mono">
                <Bar v={combined} /> {f(combined, 2)}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

function Bar({ v }: { v: number }) {
  return (
    <span className="bar">
      <span style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%` }} />
    </span>
  )
}
