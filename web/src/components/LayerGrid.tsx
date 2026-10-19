import { useMemo } from 'react'
import type { LayerData, LayerSchema, Level } from '../api'
import { rasterToDataURL, withWallFill } from '../colormap'
import { PlanOverlay } from './PlanOverlay'
import { fitBox } from '../geometry'

interface Props {
  data: LayerData
  level: Level
  layers: LayerSchema[]
  /** Layers currently selected in the single view (marked on their cards). */
  shown: string[]
  onSelect: (name: string) => void
  doors: boolean
  windows: boolean
}

/** Small multiples: every layer side by side, one card each, filling the canvas.
 *  Clicking a card opens that layer alone in the single view. */
export function LayerGrid({ data, level, layers, shown, onSelect, doors, windows }: Props) {
  const g = data.grid
  const tiles = useMemo(
    () => layers.map((l) => {
      const shownVals = withWallFill(data.layers[l.name], data.domain, data.wallFill)
      return { id: l.name, title: l.label, summary: l.summary, url: rasterToDataURL(shownVals.values, shownVals.region, g.nx, g.ny) }
    }),
    [data, layers, g],
  )

  const vb = fitBox(g)
  const w = g.nx * g.res, h = g.ny * g.res
  return (
    <div className="layer-grid">
      {tiles.map((t, i) => {
        const st = data.stats[t.id]
        return (
          <button key={t.id} className={`tile${shown.includes(t.id) ? ' on' : ''}`} onClick={() => onSelect(t.id)} title={`${t.summary} (click to analyse this layer)`}>
            <div className="tile-head">
              <span className="tile-index mono">{String(i + 1).padStart(2, '0')}</span>
              <span className="tile-title">{t.title}</span>
              {st && <span className="tile-stats mono">max {st.max.toFixed(2)} · mean {st.mean.toFixed(2)}</span>}
            </div>
            <svg viewBox={vb.join(' ')}>
              <image href={t.url} x={g.x0} y={-(g.y0 + h)} width={w} height={h} preserveAspectRatio="none" style={{ imageRendering: 'pixelated' }} />
              <PlanOverlay level={level} entrances={data.entrances} options={{ labels: false, doors, windows, debug: false }} minimal />
            </svg>
          </button>
        )
      })}
    </div>
  )
}
