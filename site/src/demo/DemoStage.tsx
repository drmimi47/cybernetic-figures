import { DEMO_COPY } from '../sections/demoCopy'
import { HOW_COPY } from '../sections/howCopy'
import type { PluginId } from '../story/loops'
import { PLUGIN_ICONS } from './icons'

/** The demo window's empty stage (demo/DemoApp.tsx), kept apart from the app so the section can show it before the
 *  app's code loads: the dark stage, a blank sheet, the rail and the pill, all greyed. */

/** the plugins on the rail, in the site's order: How it works' steps' (Read, Populate, Perceive, Present) */
export const RAIL: readonly PluginId[] = HOW_COPY.steps.flatMap((s) => s.plugins)

/** The stage with nothing on it but a blank sheet, the rail and the pill greyed: while the app loads (`loading`), and
 *  greyed out with its one line on a small screen (sections/Demo.tsx). */
export function DemoStage({ loading = false, small = false }: { loading?: boolean; small?: boolean }) {
  return (
    <div className={`ws is-shell${small ? ' is-small' : ''}`} aria-hidden={small ? undefined : true}>
      <div className="ws-stage">
        <div className="ws-sheet ws-sheet--blank" />
      </div>
      <div className="ws-rail" aria-hidden="true">
        {RAIL.map((id) => (
          <span key={id} className="ws-rail__btn">
            {PLUGIN_ICONS[id]()}
          </span>
        ))}
      </div>
      <div className="ws-foot" aria-hidden="true">
        <div className="ws-pill">
          <span className="ws-pill__ghost">{loading ? DEMO_COPY.loading : DEMO_COPY.placeholder}</span>
          <span className="ws-pill__go">{DEMO_COPY.populate}</span>
        </div>
      </div>
      {small ? <p className="ws-small">{DEMO_COPY.small}</p> : null}
    </div>
  )
}
