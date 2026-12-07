import type { PoseSpec } from './poses'
import type { Rig } from './rig'

/** A walk whose feet stay where they land. Each foot spends `DUTY` of a cycle on the floor: it lands on its heel,
 *  rolls flat, then rises onto its toe, and whichever point it stands on stays put while the body passes over it.
 *  The legs reach those points by two-bone IK (hip and knee, in the leg's plane), the ankle sets the foot's pitch,
 *  and the pelvis dips a little while both feet are down. The step cycle advances by the distance walked over the
 *  stride, so a slow walker takes short steps instead of skating. Cadence and stride follow speed and leg length,
 *  roughly as people walk (stride about 1.45 leg lengths at 1.25 m/s, shorter when slower). */

/** share of a cycle each foot is on the floor */
export const DUTY = 0.62
/** the stance's three parts: heel rocker until S1, the foot flat until S2, then up onto the toe */
const S1 = 0.14
const S2 = 0.56
/** the foot's pitch at heel strike (toe up) and at toe-off (toe down), rad */
const PITCH_STRIKE = (12 * Math.PI) / 180
const PITCH_OFF = (-38 * Math.PI) / 180
const R2D = 180 / Math.PI

const smooth = (t: number) => t * t * (3 - 2 * t)
const smoother = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)

export interface Stride {
  /** m: one cycle, two steps */
  stride: number
  /** cycles a second */
  freq: number
}

/** The stride and cadence of a body with legs `leg` m long walking at `v` m/s. */
export function strideFor(leg: number, v: number): Stride {
  const stride = Math.min(1.55 * leg, 1.45 * leg * Math.sqrt(Math.max(0.05, v) / 1.25))
  return { stride, freq: v / stride }
}

interface Foot {
  /** ankle, forward of the hip (m) and above the floor (m) */
  z: number
  y: number
  /** toe up, rad */
  pitch: number
}

export class Gait {
  private readonly a: number
  private readonly b: number
  private readonly leg: number
  private readonly ankleH: number
  private readonly heelZ: number
  private readonly toeZ: number
  private readonly hipY: number
  private readonly foot: Foot = { z: 0, y: 0, pitch: 0 }
  private readonly foot2: Foot = { z: 0, y: 0, pitch: 0 }
  private readonly start: Foot = { z: 0, y: 0, pitch: 0 }
  private readonly end: Foot = { z: 0, y: 0, pitch: 0 }
  private stride: number
  /** the last IK's overreach (m): 0 when the leg reached its foot */
  overreach = 0

  constructor(rig: Rig, v = 1.25) {
    this.a = rig.thigh
    this.b = rig.shin
    // leg length as gait studies take it: the hip's height above the floor (the foot under the ankle included)
    this.leg = rig.hipY
    this.ankleH = rig.ankleY
    // the sole's heel and toe in the ankle's frame (rig.ts `sole`, as keypoints.ts reads them)
    this.heelZ = rig.sole.heel
    this.toeZ = rig.sole.toe
    this.hipY = rig.hipY
    this.stride = strideFor(this.leg, v).stride
    this.setSpeed(v)
  }

  /** where the heel lands, forward of the hip (m) */
  private heelX = 0

  /** The hip's reach to the ankle at heel strike and at toe-off, the heel landing at `heelX`, the pelvis at its
   *  lowest. */
  private ends(heelX: number): number {
    this.heelX = heelX
    const hipY = this.hipY - 0.03 * this.leg
    const a = this.stanceFoot(0, this.start)
    const b = this.stanceFoot(1, this.end)
    return Math.max(Math.hypot(a.z, a.y - hipY), Math.hypot(b.z, b.y - hipY))
  }

  /** Set the stride and cadence for `v` m/s. The heel lands where the leg reaches heel strike and toe-off alike;
   *  a stride the leg cannot reach even so is shortened, and the cadence quickens to keep the speed. */
  setSpeed(v: number): Stride {
    let { stride } = strideFor(this.leg, v)
    const max = this.a + this.b - 0.004
    for (let k = 0; k < 40; k++) {
      this.stride = stride
      // the least of the two ends' reaches is where they are equal: a ternary search over where the heel lands
      let lo = -0.4 * this.leg
      let hi = 0.8 * this.leg
      for (let i = 0; i < 48; i++) {
        const m1 = lo + (hi - lo) / 3
        const m2 = hi - (hi - lo) / 3
        if (this.ends(m1) < this.ends(m2)) hi = m2
        else lo = m1
      }
      if (this.ends((lo + hi) / 2) <= max) break
      stride *= 0.97
    }
    return { stride: this.stride, freq: v / this.stride }
  }

  get strideLength(): number {
    return this.stride
  }

  /** The ankle while on the floor, `s` 0 (heel strike) .. 1 (toe-off) of the stance. */
  private stanceFoot(s: number, out: Foot): Foot {
    const back = s * DUTY * this.stride
    let pitch = 0
    if (s < S1) pitch = PITCH_STRIKE * (1 - smooth(s / S1))
    else if (s > S2) pitch = PITCH_OFF * smooth((s - S2) / (1 - S2))
    const c = Math.cos(pitch)
    const sn = Math.sin(pitch)
    // the point it stands on stays put (moving back under the body): the heel, or the toe once it rises
    const pz = pitch >= 0 ? this.heelZ : this.toeZ
    const px = this.heelX + (pitch >= 0 ? 0 : this.toeZ - this.heelZ) - back
    // that point in the ankle's frame, the foot pitched: (z, y) = (pz, -ankleH) turned by `pitch` about x
    const rz = pz * c + this.ankleH * sn
    const ry = -this.ankleH * c + pz * sn
    out.z = px - rz
    out.y = -ry
    out.pitch = pitch
    return out
  }

  /** The ankle of a foot `u` (0..1) through its cycle: on the floor for the first DUTY, then swung forward. */
  private footAt(u: number, out: Foot): Foot {
    if (u < DUTY) return this.stanceFoot(u / DUTY, out)
    const s = (u - DUTY) / (1 - DUTY)
    const e = smoother(s)
    out.z = this.end.z + (this.start.z - this.end.z) * e
    // lifted through the swing, the toe clear of the floor
    out.y = this.end.y + (this.start.y - this.end.y) * e + 0.075 * this.leg * Math.sin(Math.PI * s) ** 1.2
    out.pitch = this.end.pitch + (this.start.pitch - this.end.pitch) * smooth(Math.min(1, s * 1.4))
    return out
  }

  /** The legs and the pelvis's dip at `phase` (cycles; the left heel lands at whole numbers), into `spec`.
   *  `pitch`: the pelvis's forward pitch in the spec, deg, which the hips allow for. `shift`: m each foot (left, right)
   *  is set further forward than the cycle puts it, for a walker whose way bends (walk/motion.ts lays each foot on its
   *  print along the way); none by default. */
  legs(phase: number, spec: PoseSpec, pitch = 0, shift?: readonly [number, number]): void {
    const u = phase - Math.floor(phase)
    const feet = [this.footAt(u, this.foot), this.footAt((u + 0.5) % 1, this.foot2)]
    if (shift) {
      feet[0].z += shift[0]
      feet[1].z += shift[1]
    }
    // the pelvis rides as high as both legs allow, knees never quite straight: it dips while both feet are down
    const reachMax = 0.985 * (this.a + this.b)
    let hipY = this.hipY - 0.008 * this.leg
    for (const f of feet) hipY = Math.min(hipY, f.y + Math.sqrt(Math.max(0, reachMax * reachMax - f.z * f.z)))
    spec.bob = hipY - this.hipY
    this.overreach = 0
    for (const [side, f] of [
      ['L', feet[0]],
      ['R', feet[1]],
    ] as const) {
      const dz = f.z
      const dy = f.y - hipY
      const reach = Math.hypot(dz, dy)
      const c = Math.min(this.a + this.b - 1e-4, Math.max(Math.abs(this.a - this.b) + 1e-4, reach))
      this.overreach = Math.max(this.overreach, reach - c)
      const knee = Math.acos(Math.min(1, Math.max(-1, (this.a * this.a + this.b * this.b - c * c) / (2 * this.a * this.b))))
      const toFoot = Math.atan2(dz, -dy)
      const inner = Math.acos(Math.min(1, Math.max(-1, (this.a * this.a + c * c - this.b * this.b) / (2 * this.a * c))))
      const flex = (toFoot + inner) * R2D
      const bend = (Math.PI - knee) * R2D
      const limb = { flex: flex + pitch, abd: 2, twist: 0, bend, end: f.pitch * R2D - flex + bend }
      if (side === 'L') spec.legL = limb
      else spec.legR = limb
    }
  }
}
