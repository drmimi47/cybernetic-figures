import type { ReactNode } from 'react'
import { MARK_MIDDLE, MARK_PATH } from '../components/markPath'
import type { PluginId } from '../story/loops'

/** The new demo window's icons (demo/DemoApp.tsx): one family of inline SVG in How it works' manner
 *  (sections/HowItWorks.tsx): the plan's own language, one line weight, square caps and mitred corners, a figure always
 *  the site's mark seen from above (components/markPath.ts). On a 24-unit grid, drawn at the rail's size
 *  (--ws-icon); stroked in the current colour, the marks filled with it. Decorative: each button names itself. */

/** The mark as a body from above: its middle at (x, y), `k` icon units a mark unit, facing +x before `a` (degrees)
 *  turns it (HowItWorks.tsx `markD`, on this grid). */
function markD(x: number, y: number, k: number, a: number): string {
  const [mx, my] = MARK_MIDDLE
  const r = ((a + 90) * Math.PI) / 180
  const [c, s] = [Math.cos(r), Math.sin(r)]
  return MARK_PATH.replace(/(-?\d*\.?\d+) (-?\d*\.?\d+)/g, (_, u: string, v: string) => {
    const [du, dv] = [(+u - mx) * k, (+v - my) * k]
    return `${(x + du * c - dv * s).toFixed(2)} ${(y + du * s + dv * c).toFixed(2)}`
  })
}

function Svg({ children, className = 'ws-icon' }: { children: ReactNode; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {children}
    </svg>
  )
}

const Mark = ({ x, y, k = 0.42, a = -90 }: { x: number; y: number; k?: number; a?: number }) => <path className="ws-icon__mark" d={markD(x, y, k, a)} />

/** each plugin's icon on the rail */
export const PLUGIN_ICONS: Record<PluginId, () => ReactNode> = {
  // a sheet: the plan's walls with a door's swing, and the title strip at its right
  compose: () => (
    <Svg>
      <path d="M3 5H21V19H3Z" />
      <path d="M16 5V19" />
      <path d="M6 8H13V16H6ZM9.5 16V12.5" />
      <path className="ws-icon__soft" d="M13 12.5A3.5 3.5 0 0 0 9.5 16" />
    </Svg>
  ),
  // three figures standing in a room
  populate: () => (
    <Svg>
      <path d="M3 4H21V20H3Z" />
      <Mark x={8} y={9} a={-70} />
      <Mark x={16} y={10.5} a={-120} />
      <Mark x={11} y={15.5} a={-30} />
    </Svg>
  ),
  // a limb bent at its joint, the joint taken in a ring
  pose: () => (
    <Svg>
      <path d="M5 19L11 12.5L18 7" />
      <circle className="ws-icon__dot" cx={11} cy={12.5} r={1.4} />
      <circle cx={11} cy={12.5} r={4} className="ws-icon__soft" />
      <circle className="ws-icon__dot" cx={5} cy={19} r={1.2} />
      <circle className="ws-icon__dot" cx={18} cy={7} r={1.2} />
    </Svg>
  ),
  // a figure and the way it walks, round a wall to a ring
  animate: () => (
    <Svg>
      <path d="M13 3V13" />
      <path className="ws-icon__dash" d="M7 18H17V8" />
      <circle cx={17} cy={6} r={2} />
      <Mark x={6} y={18} a={0} />
    </Svg>
  ),
  // a figure and its sightlines, each ending in a dot
  perceive: () => (
    <Svg>
      <path d="M6 15L19 5M6 15L20 13M6 15L15 21" />
      <circle className="ws-icon__dot" cx={19} cy={5} r={1.3} />
      <circle className="ws-icon__dot" cx={20} cy={13} r={1.3} />
      <circle className="ws-icon__dot" cx={15} cy={21} r={1.3} />
      <Mark x={5.5} y={15} a={-20} />
    </Svg>
  ),
  // one figure on a sheet, half of it hatched: the same figure drawn another way
  render: () => (
    <Svg>
      <path d="M4 3H20V21H4Z" />
      <path className="ws-icon__soft" d="M12 7L7 12M12 10L7 15M12 13L8.5 16.5" />
      <path d="M12 6V18" />
      <Mark x={12} y={12} k={0.48} a={90} />
    </Svg>
  ),
}

export const UndoIcon = () => (
  <Svg>
    <path d="M9 14L4 9L9 4" />
    <path d="M4 9H14A6 6 0 0 1 14 21H8" />
  </Svg>
)

export const RedoIcon = () => (
  <Svg>
    <path d="M15 14L20 9L15 4" />
    <path d="M20 9H10A6 6 0 0 0 10 21H16" />
  </Svg>
)

export const PlusIcon = () => (
  <Svg>
    <path d="M12 5V19M5 12H19" />
  </Svg>
)

export const MinusIcon = () => (
  <Svg>
    <path d="M5 12H19" />
  </Svg>
)

/** full screen: four corners opening out */
export const FullIcon = () => (
  <Svg>
    <path d="M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15" />
  </Svg>
)

/** out of full screen: the four corners turned in */
export const LeaveFullIcon = () => (
  <Svg>
    <path d="M9 4V9H4M20 9H15V4M15 20V15H20M4 15H9V20" />
  </Svg>
)

export const AgainIcon = () => (
  <Svg>
    <path d="M19 12A7 7 0 1 1 16.5 6.6" />
    <path d="M17 3V7H13" />
  </Svg>
)

export const EyeIcon = ({ open }: { open: boolean }) => (
  <Svg>
    <path d="M2.5 12C5 7.5 8.2 5.5 12 5.5S19 7.5 21.5 12C19 16.5 15.8 18.5 12 18.5S5 16.5 2.5 12Z" />
    {open ? <circle className="ws-icon__dot" cx={12} cy={12} r={2.6} /> : <path d="M4 20L20 4" />}
  </Svg>
)

export const SendIcon = () => (
  <Svg>
    <path d="M12 19V5M6 11L12 5L18 11" />
  </Svg>
)

/* ---- the Pose panel's player (DemoApp.tsx PosePanel) ---- */

/** play: a triangle, filled */
export const PlayIcon = () => (
  <Svg>
    <path className="ws-icon__fill" d="M8 5.5V18.5L18.5 12Z" />
  </Svg>
)

/** pause: two bars, filled */
export const PauseIcon = () => (
  <Svg>
    <path className="ws-icon__fill" d="M7 5.5H10.5V18.5H7ZM13.5 5.5H17V18.5H13.5Z" />
  </Svg>
)

/** a frame back: a bar, then a triangle pointing to it */
export const PrevFrameIcon = () => (
  <Svg>
    <path d="M6.5 6V18" />
    <path className="ws-icon__fill" d="M18 6.5V17.5L9.5 12Z" />
  </Svg>
)

/** a frame on: a triangle, then the bar it points to */
export const NextFrameIcon = () => (
  <Svg>
    <path d="M17.5 6V18" />
    <path className="ws-icon__fill" d="M6 6.5V17.5L14.5 12Z" />
  </Svg>
)

/** orbit: an ellipse round a point, an arrow on its way round */
export const OrbitIcon = () => (
  <Svg>
    <path d="M19.2 9.6C20.4 10.4 21 11.2 21 12C21 14.5 17 16.5 12 16.5S3 14.5 3 12 7 7.5 12 7.5C13.6 7.5 15.1 7.7 16.4 8.1" />
    <path d="M14.5 5.6L16.6 8.1L13.9 9.6" />
    <circle className="ws-icon__dot" cx={12} cy={12} r={1.6} />
  </Svg>
)

/** more: three dots, one over another */
export const MoreIcon = () => (
  <Svg>
    <circle className="ws-icon__dot" cx={12} cy={5.5} r={1.6} />
    <circle className="ws-icon__dot" cx={12} cy={12} r={1.6} />
    <circle className="ws-icon__dot" cx={12} cy={18.5} r={1.6} />
  </Svg>
)

/** a dropdown's chevron */
export const ChevronIcon = () => (
  <Svg>
    <path d="M7 10L12 15L17 10" />
  </Svg>
)

/** a tick, for the item chosen in a list */
export const TickIcon = () => (
  <Svg>
    <path d="M5 12.5L10 17L19 7" />
  </Svg>
)

/** the mannequin style's swatch: the mark, as the plan draws a figure before its renderer is made */
export const MannequinSwatch = () => (
  <Svg className="ws-icon ws-icon--swatch">
    <Mark x={12} y={12} k={0.8} a={-90} />
  </Svg>
)
