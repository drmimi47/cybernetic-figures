import * as THREE from 'three'
import { applyPose, blankPose, evalPose } from '../three/poses'
import type { Rig } from '../three/rig'
import { lengthOf, solvedReaction } from './react'
import { KICK, KICK_CONTACT, PERK, SAD_IN } from './sad'

/** The Posable window's figure left alone (scene.ts mode `sad`). Pure: a small state machine stepped by time, the plan
 *  of each kick and the stone's path, so the tests can play them without a picture.
 *
 *  - `rest`: it stands and waves. While the window is on screen and it stands at rest, a timer counts; the reader's
 *    pointer over it (or a click, a drag, a finger on it) sets it back to nothing (`wake`), as anything but standing
 *    does. Once it reaches `IDLE_S`, and the waving hand is down, it goes sad.
 *  - `sad`: it eases into the sad stance and sighs (sad.ts). Asking for less motion, it stays here, still, the stone
 *    resting by its feet.
 *  - `kick`: a loop, one kick a cycle. The first stone fades in where it rests, just in front of its right foot; it
 *    looks at it, kicks it, and the stone flies off in an arc with a spin, bounces once or twice and leaves past the
 *    window's edge; a pause, and it rolls back in along the floor from the side it left by, slowing, turning as far as
 *    it rolls, and stops in front of the foot again, to be kicked again. Each cycle's kick a little different (its
 *    direction and strength), from the cycle's number, so the same every time.
 *  - `perk`: the reader came back: the loop stops, the stone fades where it is (flying on, if it was flying), and the
 *    figure lifts its head to the reader and gives a small happy wave; then `rest`, the timer from nothing. */

/** s: how long the figure, left alone, stands at rest before it goes sad. The one number to change. */
export const IDLE_S = 12

/** s: the sad stance held before the first stone; the first stone fading in at the foot; a stone rolling back in;
 *  looking at it before the kick; after it has gone, before it rolls back; the stone fading once the reader is back.
 *  `still`: a perk this much faster to a reader who asks for less motion (as scene.ts's reactions). `reach`: m, the
 *  most a stone rolling back comes in from further forward of the figure than where it rests. */
export const MOOD = { beat: 0.8, appear: 0.4, arrive: 1.2, aim: 0.6, pause: 1.3, fade: 0.45, still: 1.6, reach: 0.45 }

/** The stone: its radius (m; its middle this high when it rests on the floor); gravity (m/s2); a bounce's share of the
 *  speed down kept going up, and of the speed along kept going on; slower than `settle` (m/s) up, it rolls; a kick's
 *  speed along the floor and up (m/s), the weakest and the strongest; its way (radians, to the figure's right of where
 *  it faces) and how far a kick may stray from it; its spin (radians/s); and the longest it may fly (s). */
export const ROCK = {
  r: 0.06,
  gravity: 9.8,
  bounce: 0.42,
  grip: 0.72,
  settle: 0.4,
  speed: [1.3, 1.9] as [number, number],
  up: [2.1, 2.6] as [number, number],
  yaw: -0.55,
  stray: 0.18,
  spin: [9, 15] as [number, number],
  most: 6,
}

/** s: the mood's clips */
export const SAD_IN_S = lengthOf(SAD_IN)
export const KICK_S = lengthOf(KICK)
export const PERK_S = lengthOf(PERK)

export type IdlePhase = 'rest' | 'sad' | 'kick' | 'perk'

export interface IdleState {
  phase: IdlePhase
  /** s it has stood at rest, alone, on screen */
  idle: number
  /** s into the phase (into the cycle, kicking) */
  t: number
  /** the kick cycle it is on */
  cycle: number
  /** what it was doing when the reader came back, and how far into it (s) */
  wakeFrom: 'sad' | 'kick'
  wakeT: number
}

export const idleState = (): IdleState => ({ phase: 'rest', idle: 0, t: 0, cycle: 0, wakeFrom: 'sad', wakeT: 0 })

export interface IdleInput {
  /** it stands at rest (waving), not reacting, held, down, settling or fading away */
  standing: boolean
  /** the window is on screen */
  seen: boolean
  /** it may go sad now (the waving hand is down) */
  ready: boolean
  /** the reader asks for less motion */
  still: boolean
}

/** Where the figure stands, for the stone: its spot (m), its heading (radians), how far from the middle of the window
 *  the stone is out of sight (m, either way), and where the stone rests in front of its right foot, in its own frame
 *  (m: x to its left, z forward; `rockLocal`). */
export interface World {
  x: number
  z: number
  heading: number
  out: number
  local: { x: number; z: number }
}

/** The stone's flight: where it leaves the foot (m), its speed (m/s), and its spin (radians/s) about a level axis. */
export interface Launch {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  spin: number
  ax: number
  az: number
}

/** One kick cycle, planned when it starts. Times are s into the cycle. */
export interface KickPlan {
  cycle: number
  /** 0..1: how hard; the kick's stray (radians); the kick played this much faster */
  strength: number
  stray: number
  rate: number
  /** where the stone rests (m); whether it is the spell's first, fading in there; and where else it rolls back in from
   *  (m: past the window's edge, on the side the last kick sent it out by) */
  restX: number
  restZ: number
  first: boolean
  fromX: number
  fromZ: number
  /** the kick starts, the foot meets the stone, the kick ends */
  kickAt: number
  contact: number
  kickEnd: number
  /** s the stone flies before it is out of sight, and the cycle's length */
  fly: number
  len: number
  launch: Launch
}

export const kickPlan = (): KickPlan => ({
  cycle: -1,
  strength: 0,
  stray: 0,
  rate: 1,
  restX: 0,
  restZ: 0,
  first: true,
  fromX: 0,
  fromZ: 0,
  kickAt: 0,
  contact: 0,
  kickEnd: 0,
  fly: 0,
  len: 1,
  launch: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, ax: 1, az: 0 },
})

/** a fixed, well-mixed number in [0, 1) for a cycle and a channel (mulberry32's mix) */
function hash(cycle: number, channel: number): number {
  let t = (Math.imul(cycle + 1, 0x9e3779b1) + Math.imul(channel, 0x85ebca6b) + 0x6d2b79f5) >>> 0
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k

/** Cycle `cycle`'s kick of a stone resting at `x`, `z` for a figure standing as `world` says, into `L`. */
function aimKick(L: Launch, cycle: number, world: World, x: number, z: number): Launch {
  const a = hash(cycle, 1)
  const b = hash(cycle, 2)
  const c = hash(cycle, 3)
  const way = world.heading + ROCK.yaw + (b * 2 - 1) * ROCK.stray
  const along = lerp(ROCK.speed[0], ROCK.speed[1], a)
  L.x = x
  L.y = ROCK.r
  L.z = z
  L.vx = Math.sin(way) * along
  L.vz = Math.cos(way) * along
  L.vy = lerp(ROCK.up[0], ROCK.up[1], a * 0.7 + c * 0.3)
  // turning as it would roll that way: about up x its way
  L.ax = Math.cos(way)
  L.az = -Math.sin(way)
  L.spin = lerp(ROCK.spin[0], ROCK.spin[1], c)
  return L
}

const lastKick: Launch = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, ax: 1, az: 0 }
const lastOut: Flight = { x: 0, y: 0, z: 0, spin: 0, bounces: 0 }

/** Plan cycle `cycle`'s kick for a figure standing as `world` says, into `plan`. */
export function planKick(plan: KickPlan, cycle: number, world: World): KickPlan {
  const a = hash(cycle, 1)
  const b = hash(cycle, 2)
  plan.cycle = cycle
  plan.strength = a
  plan.stray = (b * 2 - 1) * ROCK.stray
  plan.rate = 0.92 + 0.16 * a
  const ch = Math.cos(world.heading)
  const sh = Math.sin(world.heading)
  plan.restX = world.x + world.local.x * ch + world.local.z * sh
  plan.restZ = world.z - world.local.x * sh + world.local.z * ch
  plan.first = cycle === 0
  // rolling back in: from past the edge the last kick sent it out by, along the floor, never from behind the figure
  // (no further back than where it rests, in its own frame, so it never rolls through its feet) and no more than
  // `MOOD.reach` further forward
  const last = aimKick(lastKick, Math.max(0, cycle - 1), world, plan.restX, plan.restZ)
  flightAt(last, flightEnd(last, world.out), lastOut)
  plan.fromX = (lastOut.x < world.x ? -1 : 1) * (world.out + ROCK.r * 2)
  const ahead = (plan.fromX - world.x) * sh + (lastOut.z - world.z) * ch
  const want = Math.min(world.local.z + MOOD.reach, Math.max(world.local.z, ahead))
  plan.fromZ = Math.abs(ch) > 0.2 ? world.z + (want - (plan.fromX - world.x) * sh) / ch : plan.restZ
  plan.kickAt = (plan.first ? MOOD.appear + MOOD.aim * 2 : MOOD.arrive + MOOD.aim)
  plan.contact = plan.kickAt + KICK_CONTACT / plan.rate
  plan.kickEnd = plan.kickAt + KICK_S / plan.rate
  const L = aimKick(plan.launch, cycle, world, plan.restX, plan.restZ)
  plan.fly = flightEnd(L, world.out)
  plan.len = Math.max(plan.kickEnd, plan.contact + plan.fly) + MOOD.pause
  return plan
}

export interface Flight {
  x: number
  y: number
  z: number
  /** radians turned about the launch's axis */
  spin: number
  /** bounces so far */
  bounces: number
}

/** The stone `t` s after the kick, into `out`: an arc under gravity, a bounce off the floor (losing speed each time)
 *  until it only rolls, never stopping, so it always leaves. */
export function flightAt(L: Launch, t: number, out: Flight): Flight {
  const G = ROCK.gravity
  let x = L.x
  let y = L.y
  let z = L.z
  let vx = L.vx
  let vy = L.vy
  let vz = L.vz
  let left = Math.max(0, t)
  let bounces = 0
  for (let i = 0; i < 8; i++) {
    if (vy <= 0) {
      // rolling
      x += vx * left
      z += vz * left
      y = ROCK.r
      break
    }
    const land = (vy + Math.sqrt(vy * vy + 2 * G * Math.max(0, y - ROCK.r))) / G
    if (left <= land) {
      x += vx * left
      z += vz * left
      y += vy * left - 0.5 * G * left * left
      break
    }
    x += vx * land
    z += vz * land
    y = ROCK.r
    left -= land
    bounces++
    vy = (G * land - vy) * ROCK.bounce
    vx *= ROCK.grip
    vz *= ROCK.grip
    if (vy < ROCK.settle) vy = 0
  }
  out.x = x
  out.y = Math.max(ROCK.r, y)
  out.z = z
  out.spin = L.spin * t
  out.bounces = bounces
  return out
}

const scratch: Flight = { x: 0, y: 0, z: 0, spin: 0, bounces: 0 }

/** s after the kick at which the stone is out of sight (further than `out` m either way from the window's middle). */
export function flightEnd(L: Launch, out: number): number {
  for (let t = 0; t < ROCK.most; t += 1 / 120) {
    flightAt(L, t, scratch)
    if (Math.abs(scratch.x) > out) return t
  }
  return ROCK.most
}

/** Move on by `dt` s. Returns the state. */
export function stepIdle(s: IdleState, dt: number, input: IdleInput, plan: KickPlan, world: World): IdleState {
  if (s.phase === 'rest') {
    if (!input.standing) s.idle = 0
    else if (input.seen) s.idle += dt
    if (input.standing && s.idle >= IDLE_S && input.ready) {
      s.phase = 'sad'
      s.t = 0
      s.cycle = 0
      planKick(plan, 0, world)
    }
  } else if (s.phase === 'sad') {
    s.t += dt
    if (!input.still && s.t >= SAD_IN_S + MOOD.beat) {
      s.phase = 'kick'
      s.t = 0
      planKick(plan, s.cycle, world)
    }
  } else if (s.phase === 'kick') {
    if (input.still) {
      // asked for less motion mid-loop: sad and still, the stone resting by its feet
      s.phase = 'sad'
      s.t = SAD_IN_S + MOOD.beat
    } else {
      s.t += dt
      if (s.t >= plan.len) {
        s.t -= plan.len
        s.cycle++
        planKick(plan, s.cycle, world)
      }
    }
  } else {
    s.t += dt * (input.still ? MOOD.still : 1)
    if (s.t >= PERK_S) {
      s.phase = 'rest'
      s.idle = 0
      s.t = 0
    }
  }
  return s
}

/** The reader is here (the pointer over the figure, a click on it, a finger on it): at rest, the timer starts again;
 *  sad or kicking, it perks up. Returns whether it began to perk up. */
export function wake(s: IdleState): boolean {
  s.idle = 0
  if (s.phase !== 'sad' && s.phase !== 'kick') return false
  s.wakeFrom = s.phase
  s.wakeT = s.t
  s.phase = 'perk'
  s.t = 0
  return true
}

/** Taken hold of, or a fresh figure come in: no mood, no stone, the timer from nothing. */
export function leave(s: IdleState): void {
  s.phase = 'rest'
  s.idle = 0
  s.t = 0
}

export type Clip = 'sadIn' | 'sigh' | 'kick' | 'perk'

/** The clip the figure plays: which, how far into it (s; the sigh loops, so its time may run past its length), and a
 *  key that changes whenever a new clip starts (the scene blends into it from wherever the figure is); -1, none. */
export interface ClipAt {
  clip: Clip
  t: number
  key: number
}

export function clipAt(s: IdleState, plan: KickPlan, still: boolean, out: ClipAt): ClipAt {
  out.key = -1
  if (s.phase === 'sad') {
    if (still || s.t < SAD_IN_S) {
      out.clip = 'sadIn'
      out.t = still ? SAD_IN_S : s.t
      out.key = 1
    } else {
      out.clip = 'sigh'
      out.t = s.t - SAD_IN_S
      out.key = 2
    }
  } else if (s.phase === 'kick') {
    const k = 3 + s.cycle * 3
    if (s.t < plan.kickAt) {
      out.clip = 'sigh'
      out.t = s.t
      out.key = k
    } else if (s.t < plan.kickEnd) {
      out.clip = 'kick'
      out.t = (s.t - plan.kickAt) * plan.rate
      out.key = k + 1
    } else {
      out.clip = 'sigh'
      out.t = s.t - plan.kickEnd
      out.key = k + 2
    }
  } else if (s.phase === 'perk') {
    out.clip = 'perk'
    out.t = s.t
    out.key = 0
  }
  return out
}

/** The stone as drawn: shown or not; where (m); how far it has rolled (radians about the level axis `rx`, `rz`, rolling
 *  back in) and spun (radians about the launch's level axis `ax`, `az`); and how opaque. */
export interface RockAt {
  shown: boolean
  x: number
  y: number
  z: number
  roll: number
  rx: number
  rz: number
  spin: number
  ax: number
  az: number
  opacity: number
}

export const rockAt0 = (): RockAt => ({ shown: false, x: 0, y: ROCK.r, z: 0, roll: 0, rx: 0, rz: -1, spin: 0, ax: 1, az: 0, opacity: 1 })

const fly: Flight = { x: 0, y: 0, z: 0, spin: 0, bounces: 0 }

/** The stone `t` s into a kick cycle: fading in at the foot (the spell's first) or rolling back in, at rest, flying,
 *  then gone. */
function rockInCycle(plan: KickPlan, t: number, out: RockAt): RockAt {
  const L = plan.launch
  out.ax = L.ax
  out.az = L.az
  out.opacity = 1
  out.spin = 0
  out.y = ROCK.r
  // rolling back in: turned about up x its way, as far as it has come over its radius
  const dx = plan.restX - plan.fromX
  const dz = plan.restZ - plan.fromZ
  const way = Math.hypot(dx, dz)
  out.rx = plan.first ? 0 : dz / way
  out.rz = plan.first ? -1 : -dx / way
  const rolled = plan.first ? 0 : way / ROCK.r
  if (!plan.first && t < MOOD.arrive) {
    // rolling back in from past the edge, along the floor, slowing to a stop at the foot
    const u = Math.max(0, t / MOOD.arrive)
    const k = 1 - (1 - u) * (1 - u)
    out.x = plan.fromX + dx * k
    out.z = plan.fromZ + dz * k
    out.roll = rolled * k
    out.shown = true
  } else if (t < plan.contact) {
    // at rest at the foot (the spell's first fading in there)
    out.x = plan.restX
    out.z = plan.restZ
    out.roll = rolled
    if (plan.first) out.opacity = Math.min(1, Math.max(0, t / MOOD.appear))
    out.shown = out.opacity > 0
  } else if (t < plan.contact + plan.fly) {
    flightAt(L, t - plan.contact, fly)
    out.x = fly.x
    out.y = fly.y
    out.z = fly.z
    out.roll = rolled
    out.spin = fly.spin
    out.shown = true
  } else {
    out.shown = false
  }
  return out
}

export function rockAt(s: IdleState, plan: KickPlan, still: boolean, out: RockAt): RockAt {
  if (s.phase === 'rest') {
    out.shown = false
    return out
  }
  if (s.phase === 'sad' || (s.phase === 'perk' && s.wakeFrom === 'sad')) {
    // sad and still: the stone resting by its feet, whole; otherwise it has not come yet
    if (still) {
      rockInCycle(plan, plan.contact - 1e-6, out)
      out.opacity = 1
      out.shown = true
    } else out.shown = false
    if (s.phase === 'perk') out.opacity = Math.max(0, 1 - s.t / MOOD.fade)
    if (out.opacity <= 0) out.shown = false
    return out
  }
  if (s.phase === 'kick') return rockInCycle(plan, s.t, out)
  // perking up: the stone where it was (rolling back in, stopped there), flying on if it was flying, fading from as
  // opaque as it was
  let at = s.wakeT
  if (at >= plan.contact) at = Math.min(plan.contact + plan.fly, at + s.t)
  rockInCycle(plan, at, out)
  out.opacity *= Math.max(0, 1 - s.t / MOOD.fade)
  if (out.opacity <= 0) out.shown = false
  return out
}

/** Where the stone rests in front of the figure's right foot, in the figure's own frame (m: x to its left, z forward):
 *  just ahead of the right toe as the kick meets it (sad.ts `KICK_CONTACT`), so the foot reaches it as it swings. Poses
 *  `rig` (its root at the origin, unturned) to find it. */
export function rockLocal(rig: Rig): { x: number; z: number } {
  const solved = solvedReaction(KICK, KICK_CONTACT, rig)
  rig.j.root.position.set(0, 0, 0)
  rig.j.root.quaternion.identity()
  rig.j.pelvis.position.set(0, 0, 0)
  applyPose(rig, evalPose(solved.spec, rig, blankPose()))
  rig.update()
  const toe = rig.j.ankleR.localToWorld(new THREE.Vector3(0, rig.sole.round.y, rig.sole.toe))
  return { x: toe.x, z: toe.z + solved.z + ROCK.r * 0.6 }
}
