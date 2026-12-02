import type { BodyType } from '../three/body'
import LookingGroup from './LookingGroup'

/** One mannequin that looks back (LookingGroup with one figure), seen from a little to its left. */
export default function LookingFigure({
  type = 'adult',
  className = '',
  glow = 0,
  heading = -0.42,
}: {
  type?: BodyType
  className?: string
  glow?: number
  /** the body's turn (rad, + to its left): the default faces a little toward a title on its left */
  heading?: number
}) {
  return <LookingGroup figures={[{ type, heading, glow }]} className={className} side={0.9} />
}
