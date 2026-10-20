import type { LayerData, LayerSchema } from '../api'
import { combineValues } from '../colormap'
import type { Cell } from './Viewport'

interface Props {
  cell: Cell | null
  layers: LayerSchema[]
  data: LayerData | null
  /** Layers visible in the viewport. */
  shown: string[]
  /** Each layer's influence on Populate (ADR 0045). */
  influence: (layer: string) => number
  roomName: string | null
}

const f = (v: number, d = 3) => (Number.isFinite(v) ? v.toFixed(d) : '–')

export function Inspector({ cell, layers, data, shown, influence, roomName }: Props) {
  const i = cell && data ? cell.iy * data.grid.nx + cell.ix : null
  const combined =
    i !== null && data
      ? combineValues(
          layers.map((l) => data.layers[l.name]?.[i] ?? NaN),
          layers.map((l) => influence(l.name)),
        )
      : NaN
  return (
    <div className="inspector">
      {i === null || !data || !cell ? (
        <p className="muted hint mono">Hover the plan to read its layers.</p>
      ) : (
        <>
          <div className="kv room">
            <span>room</span>
            <span>{roomName ?? '–'}</span>
          </div>
          <table className="breakdown">
            <thead>
              <tr>
                <th>layer</th>
                <th>value</th>
              </tr>
            </thead>
            <tbody>
              {layers.map((l) => (
                <tr key={l.name} className={shown.includes(l.name) ? 'current' : ''}>
                  <td>{l.label}</td>
                  <td className="mono">
                    <Bar v={data.layers[l.name][i]} /> {f(data.layers[l.name][i], 2)}
                  </td>
                </tr>
              ))}
              {layers.length > 1 && (
                <tr
                  className="product"
                  title="Every layer's mean weighted by its influence, as Generate samples it (ADR 0045)"
                >
                  <td>combined</td>
                  <td className="mono">
                    <Bar v={combined} /> {f(combined, 2)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </>
      )}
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
