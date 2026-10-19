import type { LayerData, LayerSchema } from '../api'
import { combineValues } from '../colormap'
import type { Cell } from './Viewport'
import { feetInches } from '../units'

interface Props {
  cell: Cell | null
  layers: LayerSchema[]
  data: LayerData | null
  /** Layers in the viewport (the displayed one first, then those averaged with it). */
  shown: string[]
  roomName: string | null
}

const f = (v: number, d = 3) => (Number.isFinite(v) ? v.toFixed(d) : '–')

export function Inspector({ cell, layers, data, shown, roomName }: Props) {
  const i = cell && data ? cell.iy * data.grid.nx + cell.ix : null
  const combined = i !== null && data ? combineValues(shown.map((l) => data.layers[l]?.[i] ?? NaN)) : NaN
  return (
    <div className="inspector">
      {i === null || !data || !cell ? (
        <p className="muted hint">Hover the plan to read every layer at that cell.</p>
      ) : (
        <>
          <div className="kv"><span>x</span><span className="mono">{feetInches(cell.x)}</span></div>
          <div className="kv"><span>y</span><span className="mono">{feetInches(cell.y)}</span></div>
          <div className="kv"><span>room</span><span>{roomName ?? '–'}</span></div>
          <table className="breakdown">
            <thead><tr><th>layer</th><th>value</th></tr></thead>
            <tbody>
              {layers.map((l) => (
                <tr key={l.name} className={shown.includes(l.name) ? 'current' : ''}>
                  <td>{l.label}</td>
                  <td className="mono"><Bar v={data.layers[l.name][i]} /> {f(data.layers[l.name][i], 2)}</td>
                </tr>
              ))}
              {shown.length > 1 && (
                <tr className="product" title="Mean of the shown layers, as Populate samples them (ADR 0026)">
                  <td>mean</td>
                  <td className="mono"><Bar v={combined} /> {f(combined, 2)}</td>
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
  return <span className="bar"><span style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%` }} /></span>
}
