import type { ComponentProps } from 'react'
import type { LayerData, Meta } from '../api'
import { gradientCss } from '../colormap'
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

/** The Syntax step's panel (ADR 0076): the heatmap's layers (LayerPanel; the rest of the props are its
 *  controls) and the heatmap's scale, scrolling, over the Cell inspector, anchored at the panel's foot so its
 *  readings stay in view however long the list of layers grows (ADR 0102). */
export function SyntaxPanel({ meta, data, busy, hovering, inspected, roomName, ...layers }: Props) {
  return (
    <>
      <div className="panel-tabs">
        <span className="panel-tab on">Configuration</span>
      </div>
      <div className="panel-body">
        <Hud
          title="Heatmap layers"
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
          {meta && data ? (
            <LayerPanel layers={meta.layers} params={data.layerParams} stats={data.stats} {...layers} />
          ) : (
            <p className="muted hint mono">waiting for field…</p>
          )}
        </Hud>
        {/* the heatmap's scale under the layers it reads, and what it means */}
        <div className="scale">
          <div
            className="legend"
            title="Generate: chance of a spot = max(value, 0.05) ^ tolerance, so black is rare but never impossible"
          >
            <span className="mono">0.0</span>
            <div className="ramp" style={{ backgroundImage: gradientCss }} />
            <span className="mono">1.0</span>
          </div>
          <p className="scale-note">
            How likely a figure is to stand in each spot: 0.0 (black) least likely, 1.0 (white) most. Generate places
            seeds by every layer's value, weighted by its influence.
          </p>
        </div>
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
