import type { ComponentProps } from 'react'
import type { LayerData, Meta } from '../api'
import { gradientCss } from '../colormap'
import { PLANNED } from '../plannedLayers'
import { Hud } from './Hud'
import { Inspector } from './Inspector'
import { LayerPanel } from './LayerPanel'
import type { Cell } from './Viewport'

interface Props extends Omit<ComponentProps<typeof LayerPanel>, 'layers' | 'params' | 'stats'> {
  meta: Meta | null
  data: LayerData | null
  /** The layers are being computed. */
  busy: boolean
  /** The cursor is on the plan: the inspector reads live. */
  hovering: boolean
  /** The cell the inspector reads: the last one hovered. */
  inspected: Cell | null
  /** The room under the inspected cell. */
  roomName: string | null
}

/** The Syntax step's panel (ADR 0076): under Layers (ADR 0108), the Monochromatic heatmap (its 0.0 to 1.0
 *  scale, set like the layers' influence sliders, then the layers, LayerPanel; the rest of the props are its
 *  controls) and the spatial syntax still to come, scrolling, over the Cell inspector, anchored at the
 *  panel's foot so its readings stay in view however long the list of layers grows (ADR 0102). */
export function SyntaxPanel({ meta, data, busy, hovering, inspected, roomName, ...layers }: Props) {
  return (
    <>
      <div className="panel-tabs">
        <span className="panel-tab on">Configuration</span>
      </div>
      <div className="panel-body">
        <section className="syntax-layers">
          <h3 className="options-title">Layers</h3>
        </section>
        <Hud
          title="Monochromatic heatmap"
          aside={
            busy ? (
              <span className="busy">
                <i />
                computing
              </span>
            ) : null
          }
          className="heatmap"
        >
          {/* the heatmap's scale over the layers it reads, set as their influence sliders are */}
          <div
            className="slider-row scale-row"
            title="Generate: chance of a spot = max(value, 0.05) ^ tolerance, so black is rare but never impossible"
          >
            <span className="eyebrow">value</span>
            <span className="scale-track">
              <span className="ramp" style={{ backgroundImage: gradientCss }} />
              <span className="scale-ends mono">
                <span>0.0</span>
                <span>1.0</span>
              </span>
            </span>
            <span />
          </div>
          <p className="scale-note">
            How likely a figure is to stand in each spot: 0.0 (black) least likely, 1.0 (white) most. Generate places
            seeds by every layer's value, weighted by its influence.
          </p>
          {meta && data ? (
            <LayerPanel layers={meta.layers} params={data.layerParams} stats={data.stats} {...layers} />
          ) : (
            <p className="muted hint mono">waiting for field…</p>
          )}
        </Hud>
        {PLANNED.map((l) => (
          <Hud key={l.name} title={l.name} aside="coming later" className="planned-layer">
            <p className="option-help">{l.text}</p>
            {/* an influence slider like the heatmaps', disabled: nothing is computed yet (ADR 0112) */}
            <label className="slider-row influence" title="Not built yet: it has no say in Generate">
              <span className="eyebrow">influence</span>
              <input type="range" min={0} max={1} step={0.05} value={0} disabled aria-label={`${l.name} influence`} />
              <span className="mono readout">0%</span>
            </label>
          </Hud>
        ))}
      </div>
      <div className="panel-foot">
        {/* the cell under the cursor, live; the last one read stays while the cursor is off the plan */}
        <Hud title="Cell inspector" className={`inspect${hovering ? '' : ' idle'}`}>
          {inspected && data ? (
            <Inspector
              cell={inspected}
              layers={meta?.layers ?? []}
              data={data}
              shown={layers.shown}
              influence={layers.influence}
              roomName={roomName}
            />
          ) : (
            <p className="muted hint mono">hover the plan to read a cell</p>
          )}
        </Hud>
      </div>
    </>
  )
}
