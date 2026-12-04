/** Hand-posed figures, solved offline for the opening's drawn proposals (export_house.py, export_park.py call it; the
 *  site only reads what it wrote). Each figure in a JSON list is the site's own mannequin (src/three: body.ts, rig.ts,
 *  poses.ts, kit.ts with the lay figure's parts, loaded unchanged and read-only), posed by a spec written by hand,
 *  optionally from one of the
 *  shared poses; its contacts with the drawing (soles on a floor or a tread, hips on the ground, elbows on a rail) are
 *  then solved by coordinate descent on the joint angles it names, each kept in its range. Prints one JSON document:
 *  per figure its solved spec, where it stands, and where its named points (effectors) end up, in world metres.
 *
 *      node site/scripts/pose_solve.mjs <figures.json>
 *
 *  Ported from the spike that posed the loft (2026-12-02), minus its mesh export.
 *
 *  World: y up; a figure faces +z at heading 0 (degrees, +90 faces +x). `look` [yaw, pitch] in degrees is the gaze
 *  crowd.ts adds on top of a pose (the chest follows a little, the neck more, the head the most).
 *
 *  A figure: { id, body ('adult' | 'teen' | ...), stature?, base? (a shared pose's name), spec? (merged over the base),
 *  pos? [x, y, z], heading?, look?, solve?: { params: [[name, lo, hi], ...], targets: [...], iters?, reg? } }.
 *  A param names what may move: pos.x, heading, seat, lie, bob, pelvis.0 (an angle of pelvis/spine/neck/head), armL.flex
 *  (a limb's flex/abd/bend/end/twist), look.1. A target pulls an effector to x/y/z (any of them; `ge`/`le` make it a
 *  floor or a ceiling), or to another figure's effector (`ref`). Effectors: heelL toeL ballL (the sole), handL tipL
 *  (the palm, the finger tips), eye, a joint's name (kneeL, elbowR, head...), or the extreme of a part's surface
 *  ('miny:pelvis', 'maxx:footL'). */

import { readFileSync } from 'node:fs'
import { register } from 'node:module'

const HOOKS = `
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
export async function resolve(spec, ctx, next) {
  if ((spec.startsWith('./') || spec.startsWith('../')) && ctx.parentURL && ctx.parentURL.startsWith('file:')) {
    const url = new URL(spec, ctx.parentURL)
    const file = fileURLToPath(url)
    if (!/\\.[cm]?[jt]s$/.test(file)) for (const ext of ['.ts', '.js']) if (existsSync(file + ext)) return next(url.href + ext, ctx)
  }
  return next(spec, ctx)
}`
register('data:text/javascript,' + encodeURIComponent(HOOKS))

const SITE = new URL('../', import.meta.url)
const load = (rel) => import(new URL(rel, SITE).href)
const THREE = await load('node_modules/three/build/three.module.js')
const { BODIES } = await load('src/three/body.ts')
const { Rig } = await load('src/three/rig.ts')
const { POSES, evalPose, applyPose } = await load('src/three/poses.ts')
const { kitAt, placePart } = await load('src/three/kit.ts')

const D = Math.PI / 180
// the close-up body (detail 1), the lay figure's parts as the site builds them for its close-ups
const KIT = kitAt(1, 'lay')
const SHAPES = KIT.parts
const PARTS = KIT.attach.filter((a) => a.part !== 'glow')
// limb defaults as evalPose reads them
const ARM_DEF = { flex: 4, abd: 7, bend: 10, end: 4, twist: 0 }
const LEG_DEF = { flex: 0, abd: 2, bend: 2, end: 0, twist: 4 }
const SCALARS = ['seat', 'lie', 'bob', 'crouch']
const TRUNK = ['pelvis', 'spine', 'neck', 'head']

// the foot's sole: its heel, ball and toe on the sole plane, in the foot's own frame
const SOLE = (() => {
  const p = SHAPES.foot.getAttribute('position')
  let lo = Infinity
  for (let i = 0; i < p.count; i++) lo = Math.min(lo, p.getY(i))
  let zmin = Infinity
  let zmax = -Infinity
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > lo + 1e-4) continue
    zmin = Math.min(zmin, p.getZ(i))
    zmax = Math.max(zmax, p.getZ(i))
  }
  return {
    heel: new THREE.Vector3(0, lo, zmin + 0.02),
    toe: new THREE.Vector3(0, lo, zmax - 0.03),
    ball: new THREE.Vector3(0, lo, zmax - 0.07),
  }
})()

const clone = (o) => JSON.parse(JSON.stringify(o))

function merge(base, over) {
  const out = clone(base ?? {})
  for (const [k, v] of Object.entries(over ?? {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object') out[k] = { ...out[k], ...v }
    else out[k] = clone(v)
  }
  return out
}

class Fig {
  constructor(d) {
    this.d = d
    this.id = d.id
    this.body = { ...BODIES[d.body ?? 'adult'] }
    if (d.stature) this.body.stature = d.stature
    this.rig = new Rig(this.body)
    this.spec = merge(d.base ? POSES[d.base] : {}, d.spec)
    this.pos = [...(d.pos ?? [0, 0, 0])]
    this.heading = d.heading ?? 0
    this.look = [...(d.look ?? [0, 0])]
    this.m4 = new THREE.Matrix4()
  }
  get(p) {
    const [a, b] = p.split('.')
    if (a === 'pos') return this.pos['xyz'.indexOf(b)]
    if (a === 'heading') return this.heading
    if (a === 'look') return this.look[+b]
    if (SCALARS.includes(a)) return this.spec[a] ?? 0
    if (TRUNK.includes(a)) return (this.spec[a] ?? [0, 0, 0])[+b]
    const def = a.startsWith('arm') ? ARM_DEF : LEG_DEF
    return this.spec[a]?.[b] ?? def[b]
  }
  set(p, v) {
    const [a, b] = p.split('.')
    if (a === 'pos') this.pos['xyz'.indexOf(b)] = v
    else if (a === 'heading') this.heading = v
    else if (a === 'look') this.look[+b] = v
    else if (SCALARS.includes(a)) this.spec[a] = v
    else if (TRUNK.includes(a)) {
      const arr = [...(this.spec[a] ?? [0, 0, 0])]
      arr[+b] = v
      this.spec[a] = arr
    } else this.spec[a] = { ...(this.spec[a] ?? {}), [b]: v }
  }
  pose() {
    const r = this.rig
    r.j.root.position.set(...this.pos)
    r.j.root.rotation.set(0, this.heading * D, 0)
    applyPose(r, evalPose(this.spec, r))
    const [yaw, pitch] = this.look.map((v) => v * D)
    if (yaw || pitch) {
      const e = new THREE.Euler()
      const q = new THREE.Quaternion()
      e.set(0, yaw * 0.18, 0, 'YXZ')
      r.j.spine.quaternion.multiply(q.setFromEuler(e))
      e.set(pitch * 0.4, yaw * 0.32, 0, 'YXZ')
      r.j.neck.quaternion.multiply(q.setFromEuler(e))
      e.set(pitch * 0.6, yaw * 0.5, 0, 'YXZ')
      r.j.head.quaternion.multiply(q.setFromEuler(e))
    }
    r.update()
  }
  partMatrix(at) {
    return placePart(KIT.style, this.rig, at, this.m4).clone()
  }
  attach(key) {
    // 'footL' -> the foot in slot 0; 'pelvis' -> the pelvis
    const side = key.endsWith('L') ? 0 : key.endsWith('R') ? 1 : 0
    const part = /[LR]$/.test(key) && !TRUNK.includes(key) && key !== 'chest' ? key.slice(0, -1) : key
    return PARTS.find((a) => a.part === part && a.slot === side) ?? PARTS.find((a) => a.part === part)
  }
  /** a named point on the posed figure, world metres */
  eff(name) {
    const v = new THREE.Vector3()
    const m = /^(min|max)([xyz]):(\w+)$/.exec(name)
    if (m) {
      const at = this.attach(m[3])
      const M = this.partMatrix(at)
      const p = SHAPES[at.part].getAttribute('position')
      const ax = 'xyz'.indexOf(m[2])
      let best = null
      for (let i = 0; i < p.count; i += 2) {
        v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(M)
        const c = v.getComponent(ax)
        if (!best || (m[1] === 'min' ? c < best.getComponent(ax) : c > best.getComponent(ax))) best = v.clone()
      }
      return best.toArray()
    }
    const foot = /^(heel|toe|ball)([LR])$/.exec(name)
    if (foot) return SOLE[foot[1]].clone().applyMatrix4(this.partMatrix(this.attach('foot' + foot[2]))).toArray()
    const hand = /^(hand|tip)([LR])$/.exec(name)
    if (hand) {
      // the palm's middle and the finger tips, down the hand from the wrist (rig.ts `palm`, `tip`)
      const local = new THREE.Vector3(0, -(hand[1] === 'hand' ? this.rig.palm : this.rig.tip), 0)
      return local.applyMatrix4(this.rig.j['wrist' + hand[2]].matrixWorld).toArray()
    }
    if (name === 'eye') return this.rig.eyeWorld(v).toArray()
    if (this.rig.j[name]) return this.rig.j[name].getWorldPosition(v).toArray()
    throw new Error('unknown effector ' + name)
  }
}

const byId = new Map()

function cost(f, targets, params, start, reg) {
  f.pose()
  let c = 0
  for (const t of targets) {
    const p = f.eff(t.eff)
    let goal = [t.x, t.y, t.z]
    if (t.ref) {
      const other = byId.get(t.ref.fig)
      if (other !== f) other.pose()
      const o = other.eff(t.ref.eff)
      if (other !== f) f.pose()
      const dd = t.ref.d ?? [0, 0, 0]
      const axes = t.ref.axes ?? 'xyz'
      goal = [0, 1, 2].map((i) => (axes.includes('xyz'[i]) ? o[i] + dd[i] : undefined))
    }
    for (let i = 0; i < 3; i++) {
      const g = goal[i]
      if (g === undefined || g === null) continue
      let e = p[i] - g
      if (t.ge && e > 0) e = 0
      if (t.le && e < 0) e = 0
      c += (t.w ?? 1) * e * e
    }
  }
  params.forEach(([p, lo, hi], i) => {
    c += reg * ((f.get(p) - start[i]) / (hi - lo)) ** 2
  })
  return c
}

function solve(f) {
  const s = f.d.solve
  if (!s) return 0
  const params = s.params
  const start = params.map(([p]) => f.get(p))
  const reg = s.reg ?? 1e-4
  const step = params.map(([p, lo, hi]) =>
    p.startsWith('pos') || SCALARS.includes(p) ? 0.03 : Math.min(8, (hi - lo) / 4),
  )
  let best = cost(f, s.targets, params, start, reg)
  for (let it = 0; it < (s.iters ?? 600); it++) {
    let improved = false
    params.forEach(([p, lo, hi], i) => {
      const cur = f.get(p)
      for (const dir of [1, -1]) {
        const v = Math.max(lo, Math.min(hi, cur + dir * step[i]))
        if (v === cur) continue
        f.set(p, v)
        const c = cost(f, s.targets, params, start, reg)
        if (c < best - 1e-12) {
          best = c
          improved = true
          return
        }
        f.set(p, cur)
      }
    })
    if (!improved) {
      for (let i = 0; i < step.length; i++) step[i] /= 2
      if (Math.max(...step) < 1e-3) break
    }
  }
  f.pose()
  return best
}

const EFFS = [
  'heelL', 'toeL', 'ballL', 'heelR', 'toeR', 'ballR', 'handL', 'handR', 'tipL', 'tipR', 'eye', 'head', 'kneeL', 'kneeR',
  'elbowL', 'elbowR', 'wristL', 'wristR', 'miny:pelvis', 'miny:chest', 'miny:head', 'miny:thighL', 'miny:thighR',
  'miny:shinL', 'miny:shinR', 'miny:footL', 'miny:footR', 'miny:forearmL', 'miny:forearmR', 'miny:handL',
  'miny:handR', 'maxx:pelvis', 'maxx:chest', 'maxx:footL', 'maxy:head',
]
const round = (x, n) => +x.toFixed(n)
const roundSpec = (spec) =>
  JSON.parse(JSON.stringify(spec, (_k, v) => (typeof v === 'number' ? round(v, Math.abs(v) < 2 ? 4 : 2) : v)))

const figs = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const out = []
for (const d of figs) {
  const f = new Fig(d)
  byId.set(f.id, f)
  const c = solve(f)
  f.pose()
  const effs = {}
  for (const e of [...EFFS, ...(d.report ?? [])]) effs[e] = f.eff(e).map((x) => round(x, 4))
  out.push({
    id: f.id,
    body: d.body ?? 'adult',
    stature: f.body.stature,
    base: d.base ?? null,
    spec: roundSpec(f.spec),
    pos: f.pos.map((x) => round(x, 4)),
    heading: round(f.heading, 2),
    look: f.look.map((x) => round(x, 2)),
    cost: +c.toExponential(2),
    effs,
  })
}
process.stdout.write(JSON.stringify(out))
