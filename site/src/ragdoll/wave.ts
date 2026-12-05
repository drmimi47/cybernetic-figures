import { POSES, type Limb, type PoseSpec } from '../three/poses'

/** The Posable window's figure at rest: it stands turned three-quarters to the reader, looks at them and waves with
 *  its near (left) hand, then lowers it and stands a moment before waving again. Pure functions of time, in a
 *  PoseSpec's degrees (three/poses.ts). A flung figure never gets back up: once it lies still it fades away and a
 *  fresh one fades in, waving (fade.ts). */

export const WAVE = {
  /** s: one loop, the wave and the pause after it */
  loop: 5.4,
  /** s: raising the hand */
  raise: 0.6,
  /** s into the loop: the hand starts down */
  down: 3.3,
  /** s: lowering it */
  lower: 0.75,
  /** waves a second */
  hz: 1.7,
  /** degrees: the elbow's fold at the middle of a wave, and how far it swings either way */
  bend: 72,
  swing: 24,
}

/** s into the loop shown to a reader who asks for less motion: the hand up, mid-wave */
export const STILL_T = 1.35

/** radians: the camera this far round to the figure's left of where it faces (a three-quarter view) */
export const TURN = (38 * Math.PI) / 180

const ARM_DOWN_L: Limb = POSES.stand.armL
const ARM_DOWN_R: Limb = POSES.stand.armR
/** the waving arm: out to the side, a little forward, turned so the forearm stands up and swings across the body */
const ARM_UP: Required<Limb> = { flex: 16, abd: 104, twist: 84, bend: WAVE.bend, end: -8 }

const smooth = (t: number) => {
  const c = t < 0 ? 0 : t > 1 ? 1 : t
  return c * c * (3 - 2 * c)
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k

function mixLimb(a: Limb, b: Required<Limb>, k: number, out: Required<Limb>): Required<Limb> {
  out.flex = mix(a.flex ?? 4, b.flex, k)
  out.abd = mix(a.abd ?? 7, b.abd, k)
  out.twist = mix(a.twist ?? 0, b.twist, k)
  out.bend = mix(a.bend ?? 10, b.bend, k)
  out.end = mix(a.end ?? 4, b.end, k)
  return out
}

/** A pose the wave writes into, made once, so a frame makes nothing new. */
export interface WaveSpec extends PoseSpec {
  armL: Required<Limb>
  armR: Required<Limb>
  legL: Limb
  legR: Limb
  pelvis: [number, number, number]
  spine: [number, number, number]
  neck: [number, number, number]
  head: [number, number, number]
}

export function waveSpec(): WaveSpec {
  const limb = (): Required<Limb> => ({ flex: 0, abd: 0, twist: 0, bend: 0, end: 0 })
  return {
    armL: limb(),
    armR: limb(),
    legL: { ...POSES.stand.legL },
    legR: { ...POSES.stand.legR },
    pelvis: [0, 0, 0],
    spine: [0, 0, 0],
    neck: [0, 0, 0],
    head: [0, 0, 0],
  }
}

/** 0..1: how far the hand is up at `t` s into the loop */
export function handUp(t: number): number {
  const u = ((t % WAVE.loop) + WAVE.loop) % WAVE.loop
  if (u < WAVE.raise) return smooth(u / WAVE.raise)
  if (u < WAVE.down) return 1
  return 1 - smooth((u - WAVE.down) / WAVE.lower)
}

/** The waving figure at `t` s (any real number; it loops), written into `out`. */
export function wavePose(t: number, out: WaveSpec = waveSpec()): WaveSpec {
  const k = handUp(t)
  const sway = Math.sin(t * 1.3)
  const w = Math.sin(2 * Math.PI * WAVE.hz * t) * k
  mixLimb(ARM_DOWN_L, ARM_UP, k, out.armL)
  out.armL.bend += WAVE.swing * w
  // the other arm as it stands (mixed none of the way to the raised arm), out a touch as the body leans
  mixLimb(ARM_DOWN_R, ARM_UP, 0, out.armR)
  out.armR.abd += 2 * k
  out.pelvis[0] = 0
  out.pelvis[1] = -1.5 + 0.6 * sway
  out.pelvis[2] = 0
  // a little away from the raised hand and round toward the reader, breathing
  out.spine[0] = 1 + 0.8 * sway
  out.spine[1] = 1 + 2.5 * k
  out.spine[2] = 5 * k
  out.neck[0] = 0
  out.neck[1] = 0
  out.neck[2] = 8
  // looking at the reader, the head tipped toward the hand, nodding a little with the wave
  out.head[0] = 2 + 2 * w
  out.head[1] = -5 * k
  out.head[2] = 18
  return out
}

/** The head following the reader's pointer (scene.ts `HEAD_FOLLOWS`): radians it may look away from the reader (+ to
 *  its left, the camera's side; + down), as LookingGroup.tsx clamps a row's heads, but kept so that with the wave's own
 *  turn of the head toward the reader every angle stays inside the rig's limits (tests/ragdoll.test.ts). */
export const LOOK = { yaw: [-1.15, 0.9] as [number, number], pitch: [-0.45, 0.55] as [number, number] }

/** A look `yaw`, `pitch` (radians, clamped to LOOK) shared out over the chest, the neck and the head, added to `spec`'s
 *  angles: the chest follows a little, the neck more, the head the most (the split of three/crowd.ts `write`: the
 *  spine 0.18 of the turn, the neck 0.32 and 0.4 of the nod, the head 0.5 and 0.6), in a PoseSpec's degrees rather
 *  than as turns after the pose, so the limits can be checked. */
export function lookInto(spec: WaveSpec, yaw: number, pitch: number): WaveSpec {
  const y = Math.min(LOOK.yaw[1], Math.max(LOOK.yaw[0], yaw)) * (180 / Math.PI)
  const p = Math.min(LOOK.pitch[1], Math.max(LOOK.pitch[0], pitch)) * (180 / Math.PI)
  spec.spine[2] += y * 0.18
  spec.neck[0] += p * 0.4
  spec.neck[2] += y * 0.32
  spec.head[0] += p * 0.6
  spec.head[2] += y * 0.5
  return spec
}

/** radians: the turn a figure standing at (x, z) takes to stand three-quarters on to a camera at (cx, cz) */
export function facing(x: number, z: number, cx: number, cz: number): number {
  return Math.atan2(cx - x, cz - z) - TURN
}
