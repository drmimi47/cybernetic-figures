import { useMemo } from 'react'
import type { LayerData, LayerSchema, Level } from '../api'
import { rasterToDataURL, withWallFill } from '../colormap'
import { PlanOverlay } from './PlanOverlay'
import { fitBox } from '../geometry'

interface Props {
  data: LayerData
  level: Level
  layers: LayerSchema[]
  onSelect: (name: string) => void
  doors: boolean
}

/** Small multiples: every layer side by side. */
export function LayerGrid({ data, level, layers, onSelect, doors }: Props) {
  const g = data.grid
  const tiles = useMemo(
    () => layers.map((l) => {
      const shown = withWallFill(data.layers[l.name], data.domain, data.wallFill)
      return { id: l.name, title: l.label, url: rasterToDataURL(shown.values, shown.region, g.nx, g.ny) }
    }),
    [data, layers, g],
  )

  const vb = fitBox(g)
  const w = g.nx * g.res, h = g.ny * g.res
  return (
    <div className="layer-grid">
      {tiles.map((t) => (
        <button key={t.id} className="tile" onClick={() => onSelect(t.id)} title="Open in the main viewport">
          <div className="tile-title">{t.title}</div>
          <svg viewBox={vb.join(' ')}>
            <image href={t.url} x={g.x0} y={-(g.y0 + h)} width={w} height={h} preserveAspectRatio="none" />
            <PlanOverlay level={level} entrances={data.entrances} options={{ labels: false, doors, windows: true, debug: false }} minimal />
          </svg>
        </button>
      ))}
    </div>
  )
}
