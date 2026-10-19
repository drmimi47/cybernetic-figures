import type { LayerData, LayerSchema } from '../api'
import type { Cell } from './Viewport'
import { feetInches } from '../units'

interface Props {
  cell: Cell | null
  layers: LayerSchema[]
  data: LayerData | null
  display: string
  roomName: string | null
}

const f = (v: number, d = 3) => (Number.isFinite(v) ? v.toFixed(d) : '–')

export function Inspector({ cell, layers, data, display, roomName }: Props) {
  const i = cell && data ? cell.iy * data.grid.nx + cell.ix : null
  return (
    <div className="inspector">
      <section>
        <h3>Cell inspector</h3>
        {i === null || !data || !cell ? (
          <p className="muted">Hover the plan to read every layer at that cell.</p>
        ) : (
          <>
            <div className="kv"><span>position</span><span>x {feetInches(cell.x)} · y {feetInches(cell.y)}</span></div>
            <div className="kv"><span>room</span><span>{roomName ?? '–'}</span></div>
            <table className="breakdown">
              <thead><tr><th>layer</th><th>value</th></tr></thead>
              <tbody>
                {layers.map((l) => (
                  <tr key={l.name} className={display === l.name ? 'current' : ''}>
                    <td>{l.label}</td>
                    <td><Bar v={data.layers[l.name][i]} /> {f(data.layers[l.name][i], 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
    </div>
  )
}

function Bar({ v }: { v: number }) {
  return <span className="bar"><span style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%` }} /></span>
}
