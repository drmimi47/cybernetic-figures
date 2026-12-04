import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { inflateSync } from 'node:zlib'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { PARK_SHARED, type HouseData, type LoftData, type ParkData } from '../src/opening/data'
import { ARRIVAL, CUT_FILL, FILL, LOOKS, POCHE_FILL, closeRegion, fitRegion, houseAt, mixRegion, type Region } from '../src/opening/house'
import { DOWN, DRONE, POP, SCATTER, arrivalOf, fitShot, monotone, parkAt, type ParkShot } from '../src/opening/park'
import { TIMING } from '../src/story/script'
import { BODIES, type BodyType } from '../src/three/body'
import { applyPose, evalPose, POSES, type PoseSpec } from '../src/three/poses'
import { Rig } from '../src/three/rig'
import { kitAt } from '../src/three/kit'

/** The opening's park and loft (opening/): their data as the exporters wrote it (scripts/export_park.py,
 *  export_house.py), the loft's brief as v1's brief reader reads it (web/src/brief.ts), their timing, and the play
 *  pose's feet on the floor for every body. */

const ROOT = resolve(__dirname, '../..')
const DATA = resolve(__dirname, '../public/data')
const park = JSON.parse(readFileSync(resolve(DATA, 'park.json'), 'utf8')) as ParkData
const house = JSON.parse(readFileSync(resolve(DATA, 'house.json'), 'utf8')) as HouseData
const back = readFileSync(resolve(DATA, 'house-back.svg'), 'utf8')
const front = readFileSync(resolve(DATA, 'house-front.svg'), 'utf8')
const LOFT = resolve(__dirname, '../public/renders/loft')
const loft = JSON.parse(readFileSync(resolve(LOFT, 'loft.json'), 'utf8')) as LoftData
const FORBIDDEN = ['tracked', 'detected', 'estimated', 'exact match', 'centred', "in the project's style"]
/** the riverfront seen on: w, h and the px kept clear at the foot for the brief's box (desktop, laptop, ultrawide,
 *  square-ish, phone) */
const PARK_SCREENS: [number, number, number][] = [
  [1880, 963, 141],
  [1600, 900, 180],
  [2560, 1080, 150],
  [1280, 1024, 160],
  [390, 844, 171],
]
/** px: the tallest a figure posed by its area's rule is drawn; those drawn taller, the drone comes close to, are posed by
 *  hand (the rule's tallest are about 27 px, on an ultrawide screen; the hand's about 80) */
const BY_RULE_PX = 40

/** An 8-bit grey PNG (as PIL writes an 'L' image) as its width, height and pixels, row by row. */
function readGrey(path: string): { w: number; h: number; px: Uint8Array } {
  const buf = readFileSync(path)
  let at = 8
  let w = 0
  let h = 0
  const idat: Buffer[] = []
  while (at < buf.length) {
    const len = buf.readUInt32BE(at)
    const type = buf.toString('latin1', at + 4, at + 8)
    const body = buf.subarray(at + 8, at + 8 + len)
    if (type === 'IHDR') {
      w = body.readUInt32BE(0)
      h = body.readUInt32BE(4)
      if (body[8] !== 8 || body[9] !== 0 || body[12] !== 0) throw new Error(`${path}: not an 8-bit grey PNG`)
    } else if (type === 'IDAT') idat.push(body)
    at += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat))
  const px = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (w + 1)]
    for (let x = 0; x < w; x++) {
      const v = raw[y * (w + 1) + 1 + x]
      const a = x > 0 ? px[y * w + x - 1] : 0
      const b = y > 0 ? px[(y - 1) * w + x] : 0
      const c = x > 0 && y > 0 ? px[(y - 1) * w + x - 1] : 0
      const p = a + b - c
      const pa = Math.abs(p - a)
      const pb = Math.abs(p - b)
      const pc = Math.abs(p - c)
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      px[y * w + x] = (v + [0, a, b, (a + b) >> 1, paeth][f]) & 255
    }
  }
  return { w, h, px }
}

const FOOT = kitAt(1).parts.foot.getAttribute('position')
/** m: the lowest point of a posed body's feet, from the soles of the mesh drawn */
function soleOf(rig: Rig): number {
  rig.update()
  const v = new THREE.Vector3()
  const size = new THREE.Matrix4().makeScale(rig.scale.foot.x, rig.scale.foot.y, rig.scale.foot.z)
  let lo = Infinity
  for (const side of ['L', 'R'] as const) {
    const M = new THREE.Matrix4().multiplyMatrices(rig.j[`ankle${side}`].matrixWorld, size)
    for (let i = 0; i < FOOT.count; i++) lo = Math.min(lo, v.set(FOOT.getX(i), FOOT.getY(i), FOOT.getZ(i)).applyMatrix4(M).y)
  }
  return lo
}
function posed(type: BodyType, spec: PoseSpec): Rig {
  const rig = new Rig(BODIES[type])
  applyPose(rig, evalPose(spec, rig))
  return rig
}

describe('the play pose', () => {
  it("keeps every body's feet on the floor, its crouch as deep for each as its hips are high", () => {
    for (const type of Object.keys(BODIES) as BodyType[]) {
      const stand = soleOf(posed(type, POSES.stand))
      const play = soleOf(posed(type, POSES.play))
      expect(Math.abs(play - stand), type).toBeLessThan(0.01)
    }
    expect((POSES.play as PoseSpec).bob).toBeUndefined()
    expect(POSES.play.crouch).toBeLessThan(0)
  })
})

describe('the riverfront: v1 placed them; those the camera comes close to posed by hand, the rest by rule', () => {
  const ROAD_BRIDGE = 'Road bridge'

  it("has v1's placements from its two runs, on the sheet, each with its body, its pose and its heading", () => {
    expect(park.name).toBe('M-A')
    const v1 = { layer: 'path_activity', blend: ['exterior_visibility'] }
    expect(park.populate.riverfront).toMatchObject({ ...v1, count: 520 })
    expect(park.populate.bridge).toMatchObject({ ...v1, count: 18 })
    // the road bridge's deck populated again on its own, as a designer selects an area: its placements replace the
    // whole riverfront run's few there
    const bridge = park.figures.filter((f) => f.run === 'bridge')
    expect(bridge).toHaveLength(park.populate.bridge.count)
    for (const f of park.figures) expect(f.space === ROAD_BRIDGE, `${f.run} ${f.i}`).toBe(f.run === 'bridge')
    const river = park.figures.filter((f) => f.run === 'riverfront')
    expect(river.length).toBeLessThan(park.populate.riverfront.count)
    expect(river.length).toBeGreaterThan(park.populate.riverfront.count - 10)
    for (const run of [river, bridge]) {
      const seen = new Set(run.map((f) => f.i))
      expect(seen.size).toBe(run.length)
      for (const f of run) expect(f.i).toBeLessThan(park.populate[f.run].count)
    }
    const [x0, y0, x1, y1] = park.extent
    park.figures.forEach((f, i) => {
      expect(f.id).toBe(i)
      expect(['hand', 'rule']).toContain(f.by)
      expect(f.x).toBeGreaterThan(x0)
      expect(f.x).toBeLessThan(x1)
      expect(f.y).toBeGreaterThan(y0)
      expect(f.y).toBeLessThan(y1)
      expect(f.value).toBeGreaterThanOrEqual(0)
      expect(f.value).toBeLessThanOrEqual(1)
      expect(Object.keys(BODIES)).toContain(f.body)
      expect(Math.abs(f.h)).toBeLessThanOrEqual(180)
      if (f.pose === 'walk') expect(f.phase).toBeGreaterThanOrEqual(0)
    })
  })

  it('gives each figure a pose the site has, or one of its own solved for that body', () => {
    for (const f of park.figures) {
      // walking is the gait's, the rest the shared list's
      if ((PARK_SHARED as readonly string[]).includes(f.pose)) expect(f.pose === 'walk' || f.pose in POSES, f.pose).toBe(true)
      else expect(park.poses[f.pose]?.[f.body], `${f.id} ${f.pose} ${f.body}`).toBeDefined()
    }
    // the shared list is left as it was: none of the park's own is in it
    for (const name of Object.keys(park.poses)) expect(Object.keys(POSES)).not.toContain(name)
    // a wheelchair user pushes along or rests in the chair, never on the lawn
    for (const f of park.figures.filter((p) => p.body === 'wheelchair')) expect(['walk', 'wheel']).toContain(f.pose)
  })

  it('draws what the anglers, the photographers and the cyclist hold from their hands: a rod over the rail', () => {
    for (const f of park.figures) {
      const held = park.props[f.pose]
      if (!held) continue
      expect(held[f.body], `${f.id} ${f.pose} ${f.body}`).toBeDefined()
    }
    for (const [name, byBody] of Object.entries(park.props)) {
      expect(Object.keys(park.poses)).toContain(name)
      for (const seg of Object.values(byBody)) {
        expect(seg.length % 6).toBe(0)
        for (const v of seg) expect(Number.isFinite(v)).toBe(true)
      }
    }
    // the rod rises over the railing and reaches out past it
    for (const seg of Object.values(park.props.fish)) {
      const ys = seg.filter((_, k) => k % 3 === 1)
      const zs = seg.filter((_, k) => k % 3 === 2)
      expect(Math.max(...ys)).toBeGreaterThan(park.drawing.railH)
      expect(Math.max(...zs)).toBeGreaterThan(2)
    }
    const anglers = park.figures.filter((f) => f.pose === 'fish')
    expect(anglers.length).toBeGreaterThanOrEqual(3)
    for (const f of anglers) expect(f.space).toBe(ROAD_BRIDGE)
  })

  it('poses by hand everyone on the road bridge and everyone the drone comes close to, on any screen', () => {
    for (const f of park.figures.filter((p) => p.run === 'bridge')) expect(f.by, `bridge ${f.i}`).toBe('hand')
    const cam = new THREE.PerspectiveCamera(20, 1, 1, 2500)
    const foot = new THREE.Vector3()
    const head = new THREE.Vector3()
    const arrive = park.figures.map((f) => arrivalOf(f.x, f.y))
    const byRule = new Set<string>()
    for (const [w, h, dock] of PARK_SCREENS) {
      for (let k = DRONE[0][0]; k <= 1; k += 0.005) {
        fitShot(cam, parkAt(k).cam, w, h, dock)
        cam.updateMatrixWorld()
        park.figures.forEach((f, j) => {
          if (f.by === 'hand' || k < arrive[j]) return
          foot.set(f.x, 0, -f.y).project(cam)
          head.set(f.x, 1.7, -f.y).project(cam)
          const seen = Math.abs(foot.x) <= 1 && Math.abs(foot.y) <= 1 && foot.z < 1
          const px = Math.hypot((head.x - foot.x) * w, (head.y - foot.y) * h) / 2
          if (seen && px > BY_RULE_PX) byRule.add(`${k.toFixed(3)}: ${f.run} ${f.i} (${f.x}, ${f.y}) ${px.toFixed(0)} px at ${w}x${h}`)
        })
      }
    }
    expect([...byRule]).toEqual([])
    // and the rest by their area's rule: most of the riverfront
    expect(park.figures.filter((f) => f.by === 'rule').length).toBeGreaterThan(park.figures.length / 2)
  })

  it("marks every heading turned from v1's, and keeps the rest as v1 gave them", () => {
    let turned = 0
    for (const f of park.figures) {
      expect(f.v1).not.toBeNull()
      const d = Math.abs(((f.h - f.v1! + 540) % 360) - 180)
      if (f.turned) {
        turned++
        expect(d).toBeGreaterThan(0.4)
      } else expect(d).toBeLessThan(0.6)
    }
    expect(turned).toBeGreaterThan(0)
  })

  it('rests each of its own poses on the ground: the hips sitting, the body lying, the feet otherwise', () => {
    for (const [name, byBody] of Object.entries(park.poses)) {
      for (const [type, spec] of Object.entries(byBody) as [BodyType, PoseSpec][]) {
        const c = park.contacts[name]?.[type]
        expect(c, `${name} ${type}`).toBeDefined()
        for (const [part, d] of Object.entries(c!)) expect(Math.abs(d), `${name} ${type} ${part}`).toBeLessThanOrEqual(0.03)
        // sitting or lying on the hips, standing on the soles
        expect(c!.pelvis ?? c!.soles, `${name} ${type}`).toBeDefined()
        // and drawn so: no foot through the ground
        expect(soleOf(posed(type, spec)), `${name} ${type}`).toBeGreaterThan(-0.03)
      }
    }
  })

  it("eases the drone's channels through their keys, never past one, flat at the ends and where they turn", () => {
    const f = monotone([
      [0, 0],
      [0.4, 10],
      [0.5, 10],
      [1, 30],
    ])
    expect(f(-1)).toBe(0)
    expect(f(2)).toBe(30)
    let prev = -Infinity
    for (let t = 0; t <= 1; t += 0.001) {
      const v = f(t)
      expect(v, `${t}`).toBeGreaterThanOrEqual(prev - 1e-12)
      if (t >= 0.4 && t <= 0.5) expect(v, `${t}`).toBeCloseTo(10, 9)
      prev = v
    }
    expect((f(0.001) - f(0)) / 0.001).toBeLessThan(1)
    expect((f(1) - f(0.999)) / 0.001).toBeLessThan(1)
  })

  it('flies low and tilted up the road bridge, climbs, turns straight down and rises to the whole riverfront as a plan', () => {
    const open = TIMING.park.open
    const [go, first] = DRONE[0]
    expect(go).toBe(open.pull[0])
    // held low over the deck's south end, tilted, while the brief is typed; off as it is sent
    const same = (a: ParkShot, b: ParkShot, at: string) => {
      for (const key of Object.keys(b) as (keyof ParkShot)[]) expect(a[key], `${at} ${key}`).toBeCloseTo(b[key], 9)
    }
    for (const k of [0, open.type[0], open.type[1], go]) same(parkAt(k).cam, first, `${k}`)
    expect(first.el).toBeLessThan(30)
    expect(first.w).toBeLessThan(80)
    expect(parkAt(open.away[0]).cam.y).toBeGreaterThan(first.y)
    // tilting only up; straight down from DOWN on, and only from then the plan's marks come in
    let el = 0
    for (let k = 0; k <= 1; k += 0.002) {
      const s = parkAt(k)
      expect(s.cam.el, `${k}`).toBeGreaterThanOrEqual(el - 1e-9)
      el = s.cam.el
      if (k < DOWN) {
        expect(s.cam.el, `${k}`).toBeLessThan(90)
        expect(s.marks, `${k}`).toBe(0)
      } else expect(s.cam.el, `${k}`).toBeCloseTo(90, 9)
      expect(s.marks).toBeGreaterThanOrEqual(0)
    }
    expect(parkAt(0.7).cam.el).toBeGreaterThan(45)
    expect(parkAt(DOWN + 0.05).marks).toBe(1)
    // the end: the whole riverfront, a plan, all of the sheet (and so everyone on it) on screen
    const end = parkAt(1)
    same(end.cam, DRONE[DRONE.length - 1][1], 'end')
    expect(end.cam).toMatchObject({ el: 90, az: 0, plan: 1 })
    const cam = new THREE.PerspectiveCamera(20, 1, 1, 2500)
    const v = new THREE.Vector3()
    const [x0, y0, x1, y1] = park.extent
    for (const [w, h, dock] of PARK_SCREENS) {
      fitShot(cam, end.cam, w, h, dock)
      cam.updateMatrixWorld()
      for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
        v.set(x, 0, -y).project(cam)
        expect(Math.max(Math.abs(v.x), Math.abs(v.y)), `${w}x${h} corner ${x}, ${y}`).toBeLessThanOrEqual(1 + 1e-9)
      }
    }
    // eased and continuous: from one frame to the next, no channel jumps; it sets off and lands without a jolt
    const F = 1 / (60 * TIMING.park.intro)
    let prev = parkAt(0).cam
    for (let k = F; k <= 1 + 1e-9; k += F) {
      const c = parkAt(k).cam
      const at = `${k.toFixed(4)}`
      expect(Math.hypot(c.x - prev.x, c.y - prev.y) / prev.w, at).toBeLessThan(0.012)
      expect(Math.abs(Math.log(c.w / prev.w)), at).toBeLessThan(0.02)
      expect(Math.abs(c.el - prev.el), at).toBeLessThan(0.7)
      expect(Math.abs(c.az - prev.az), at).toBeLessThan(0.2)
      expect(Math.abs(c.plan - prev.plan), at).toBeLessThan(0.012)
      prev = c
    }
    const still = (a: number, b: number) => Math.hypot(parkAt(b).cam.x - parkAt(a).cam.x, parkAt(b).cam.y - parkAt(a).cam.y)
    expect(still(go, go + F)).toBeLessThan(0.01)
    expect(still(1 - F, 1)).toBeLessThan(0.01)
  })

  it('while tilted, never shows past the modelled riverfront, nor flies into what it shows', () => {
    const cam = new THREE.PerspectiveCamera(20, 1, 1, 2500)
    const ray = new THREE.Raycaster()
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
    const hit = new THREE.Vector3()
    const ahead = new THREE.Vector3()
    const [x0, y0, x1, y1] = park.extent
    for (const [w, h, dock] of PARK_SCREENS) {
      for (let k = 0; k < DOWN; k += 0.0025) {
        const s = parkAt(k)
        fitShot(cam, s.cam, w, h, dock)
        cam.updateMatrixWorld()
        cam.getWorldDirection(ahead)
        // well above the bridge's lamps and the figures
        expect(cam.position.y, `${k} at ${w}x${h}`).toBeGreaterThan(30)
        for (let i = 0; i <= 16; i++) {
          const u = -1 + i / 8
          for (const [px, py] of [[u, 1], [u, -1], [1, u], [-1, u]]) {
            ray.setFromCamera(new THREE.Vector2(px, py), cam)
            const at = `${k.toFixed(4)} edge ${px}, ${py} at ${w}x${h}`
            // every ray through the screen's edge meets the ground (no sky), inside the riverfront modelled
            expect(ray.ray.intersectPlane(ground, hit), at).not.toBeNull()
            expect(Math.min(hit.x - x0, x1 - hit.x, -hit.z - y0, y1 + hit.z), at).toBeGreaterThan(5)
            // and the nearest of it (a head's height up) lies past the camera's near plane
            if (py === -1) expect(hit.sub(cam.position).dot(ahead) * (1 - 1.8 / cam.position.y), at).toBeGreaterThan(cam.near)
          }
        }
      }
    }
  })

  it('brings its people in as the drone comes to them: the bridge ahead of it, in the order it flies, the rest as it rises', () => {
    const open = TIMING.park.open
    const arrive = park.figures.map((f) => arrivalOf(f.x, f.y))
    // none before the brief is sent, everyone up within the park's wave, before the end
    for (const t of arrive) {
      expect(t).toBeGreaterThanOrEqual(open.away[0])
      expect(t).toBeGreaterThanOrEqual(open.wave[0])
      expect(t + SCATTER + POP).toBeLessThanOrEqual(open.wave[1])
    }
    expect(open.wave[1]).toBeLessThanOrEqual(1)
    const cam = new THREE.PerspectiveCamera(20, 1, 1, 2500)
    const v = new THREE.Vector3()
    const seenAt = (x: number, y: number, t: number, [w, h, dock]: [number, number, number]) => {
      fitShot(cam, parkAt(Math.min(1, t + POP / 2)).cam, w, h, dock)
      cam.updateMatrixWorld()
      return v.set(x, 0.9, -y).project(cam)
    }
    const [desk, phone] = [PARK_SCREENS[0], PARK_SCREENS[4]]
    // the bridge's people while the drone flies low, up the deck in the order it comes to them, each popping up on
    // screen ahead of the middle of the view
    const bridge = park.figures.filter((f) => f.run === 'bridge').sort((a, b) => a.y - b.y)
    let last = 0
    for (const f of bridge) {
      const t = arrivalOf(f.x, f.y)
      expect(t, `${f.id}`).toBeLessThan(DOWN)
      expect(t, `${f.id}`).toBeGreaterThanOrEqual(last - 0.01)
      last = t
      for (const screen of [desk, phone]) {
        const p = seenAt(f.x, f.y, t, screen)
        expect(Math.abs(p.x), `${f.id} at ${screen[0]}`).toBeLessThan(0.95)
        expect(p.y, `${f.id} at ${screen[0]}`).toBeGreaterThan(0)
        expect(p.y, `${f.id} at ${screen[0]}`).toBeLessThan(0.95)
      }
    }
    // and nearly all the rest pop up where they are seen, as the view widens over them
    for (const screen of [desk, phone]) {
      const off = park.figures.filter((f, j) => {
        const p = seenAt(f.x, f.y, arrive[j], screen)
        return Math.max(Math.abs(p.x), Math.abs(p.y)) > 1
      })
      expect(off.length, `at ${screen[0]}`).toBeLessThan(park.figures.length * 0.06)
    }
  })
})

describe('the loft: three figures posed by hand', () => {
  it("has the brief v1's brief reader reads as a teenager reading and two adults talking", async () => {
    const reader = (await import(/* @vite-ignore */ pathToFileURL(resolve(ROOT, 'web/src/brief.ts')).href)) as {
      readBrief: (b: string) => { people: { type: string; pose: string; aid: boolean }[]; notes: string[] }
    }
    const read = reader.readBrief(house.brief)
    expect(read.notes).toEqual([])
    expect(read.people.map((p) => `${p.type}·${p.pose}`).sort()).toEqual(['adult·talk', 'adult·talk', 'teenager·read'])
    expect(read.people.every((p) => !p.aid)).toBe(true)
  })

  it('has its figures, each solved to rest where it rests, in the bodies the brief names', () => {
    expect(house.name).toBe('R-B')
    expect(house.figures.map((f) => [f.id, f.body])).toEqual([
      ['B1', 'adult'],
      ['B2', 'adult'],
      ['B3', 'teen'],
    ])
    expect([...ARRIVAL].sort()).toEqual(house.figures.map((f) => f.id))
    for (const f of house.figures) {
      expect(f.pos).toHaveLength(3)
      expect(Object.keys(f.contacts).length).toBeGreaterThan(0)
      for (const [part, d] of Object.entries(f.contacts)) expect(Math.abs(d), `${f.id} ${part}`).toBeLessThanOrEqual(0.02)
      expect(Object.keys(POSES)).toContain(f.blend)
    }
    const [x0, x1, y0, y1] = house.frames.full
    const [zx0, zx1, zy0, zy1] = house.frames.zoom
    expect(zx0).toBeGreaterThan(x0)
    expect(zx1).toBeLessThan(x1)
    expect(zy0).toBeGreaterThan(y0)
    expect(zy1).toBeLessThan(y1)
    // the figures are in the close view, the mezzanine's adult with room over its head
    for (const f of house.figures) {
      expect(f.pos[0]).toBeGreaterThan(zx0)
      expect(f.pos[0]).toBeLessThan(zx1)
      expect(f.pos[1] + f.stature).toBeLessThan(zy1 - 0.3)
    }
  })

  it('centres the close view on the drawing where the box is wide, on the figures where it is narrow', () => {
    const { full, zoom } = house.frames
    const mid = (r: Region) => (r[0] + r[1]) / 2
    const pads = (w: number) => ({ top: 40, right: Math.min(64, w * 0.05), bottom: 190, left: Math.min(64, w * 0.05) })
    for (const [w, h] of [
      [1528, 730],
      [1280, 670],
      [1024, 710],
      [390, 700],
      [820, 1100],
    ]) {
      const pad = pads(w)
      const fit = fitRegion(zoom, w, h, pad)
      const r = closeRegion(zoom, full, w, h, pad)
      // the same scale and height as the close view fitted, only slid sideways
      expect(r[1] - r[0]).toBeCloseTo(fit[1] - fit[0], 9)
      expect(r[2]).toBeCloseTo(fit[2], 9)
      expect(r[3]).toBeCloseTo(fit[3], 9)
      const scale = w / (r[1] - r[0])
      const inner = [r[0] + pad.left / scale, r[1] - pad.right / scale]
      const across = inner[1] - inner[0]
      if (across >= full[1] - full[0]) {
        // the whole drawing's width shows: it is in the middle of the box
        expect((inner[0] + inner[1]) / 2).toBeCloseTo(mid(full), 6)
      } else if (across <= zoom[1] - zoom[0] + 1e-9) {
        expect((inner[0] + inner[1]) / 2).toBeCloseTo(mid(zoom), 6)
      }
      // the figures are always in view
      for (const f of house.figures) {
        expect(f.pos[0]).toBeGreaterThan(inner[0])
        expect(f.pos[0]).toBeLessThan(inner[1])
      }
    }
  })

  it('is drawn in two layers on one section, the book in the front one, with no annotations', () => {
    const [x0, x1, y0, y1] = house.frames.full
    for (const [svg, side] of [
      [back, 'back'],
      [front, 'front'],
    ] as const) {
      expect(svg).toMatch(new RegExp(`<svg[^>]*class="house-section house-section-${side}"`))
      const vb = /viewBox="([^"]+)"/.exec(svg)![1].split(' ').map(Number)
      ;[x0, -y1, x1 - x0, y1 - y0].forEach((v, i) => expect(vb[i]).toBeCloseTo(v, 6))
      // no dimensions, room names, level marks or title block (taken off 2026-12-02): no text at all
      expect(svg).not.toMatch(/<text/)
    }
    expect(front).toMatch(/<g class="prop" data-fig="B3"/)
    expect(back).not.toMatch(/class="prop"/)
  })

  it('opens close on where its figures will be, brings them one after another, a moment on them, then pulls out', () => {
    const open = TIMING.house.open
    // close from the start of its typing
    expect(houseAt(open.type[0]).push).toBe(1)
    const before = houseAt(open.wave[0])
    for (const id of ARRIVAL) expect(before.arrive[id]).toBe(0)
    expect(before.push).toBe(1)
    // all three in, and seen close for a while, before the view pulls out to the whole section
    expect(open.pull[0]).toBeGreaterThan(open.wave[1])
    expect((open.pull[0] - open.wave[1]) * TIMING.house.intro).toBeGreaterThanOrEqual(1.5)
    const end = houseAt(1)
    for (const id of ARRIVAL) expect(end.arrive[id]).toBe(1)
    expect(end.push).toBe(0)
    // each starts after the one before, and is in before the camera moves in
    let last = -1
    for (const id of ARRIVAL) {
      const first = [...Array(1001).keys()].map((i) => i / 1000).find((k) => houseAt(k).arrive[id] > 0)!
      expect(first).toBeGreaterThan(last)
      last = first
    }
    expect(houseAt(open.wave[1]).arrive[ARRIVAL[ARRIVAL.length - 1]]).toBe(1)
    expect(open.pull[0]).toBeGreaterThan(open.wave[0])
  })

  it('turns its figures into cutouts with their skeletons, then poché silhouettes, all while close, then pulls out', () => {
    const T = TIMING.house
    const open = T.open
    // still 15 s on screen, as every drawing is
    expect(T.intro + T.hold).toBe(15)
    // porcelain as they arrive
    for (const k of [open.type[0], open.wave[0], open.wave[1]]) {
      expect(houseAt(k).cut).toBe(0)
      expect(houseAt(k).poche).toBe(0)
    }
    // the cutout once all three are in, seen close a while before the first fill
    expect(LOOKS.cut[0]).toBeGreaterThan(open.wave[1])
    expect(LOOKS.cut[1]).toBeLessThan(LOOKS.poche[0])
    expect((LOOKS.poche[0] - LOOKS.cut[1]) * T.intro).toBeGreaterThanOrEqual(0.6)
    // every silhouette whole, still close, before the view moves: the pull out starts after the fill (2026-12-03)
    expect(LOOKS.poche[1]).toBeLessThanOrEqual(open.pull[0])
    const close = houseAt(open.pull[0])
    expect(close).toMatchObject({ push: 1, cut: 1, poche: 1 })
    for (const id of ARRIVAL) expect(close.fill[id]).toBe(1)
    // and whole at the end of the intro: the hold, and the still frame under reduced motion (each drawing's last)
    const end = houseAt(1)
    expect(end).toMatchObject({ push: 0, cut: 1, poche: 1 })
    for (const id of ARRIVAL) expect(end.fill[id]).toBe(1)
    // each look only goes forward, and the book's figure is in throughout (the book shows with it)
    let last = houseAt(0)
    for (let i = 1; i <= 400; i++) {
      const s = houseAt(i / 400)
      expect(s.cut).toBeGreaterThanOrEqual(last.cut)
      expect(s.poche).toBeGreaterThanOrEqual(last.poche)
      expect(s.push).toBeLessThanOrEqual(last.push)
      if (s.cut > 0) expect(s.arrive.B3).toBe(1)
      for (const id of ARRIVAL) {
        expect(s.fill[id]).toBeGreaterThanOrEqual(last.fill[id])
        // a figure fills only once it is a cutout, and while the view is close
        if (s.fill[id] > 0) expect(s.cut, `${i}`).toBe(1)
        if (s.fill[id] > 0 && s.fill[id] < 1) expect(s.push, `${i}`).toBe(1)
      }
      // the view moves only once every figure is filled
      if (s.push < 1) for (const id of ARRIVAL) expect(s.fill[id], `${i}`).toBe(1)
      last = s
    }
  })

  it('fills its silhouettes up one after another, in the order its figures arrived, before the pull', () => {
    const T = TIMING.house
    const [p0, p1] = LOOKS.poche
    // each fill a while long, all of them within the poché's share of the intro
    expect((p1 - p0) * FILL * T.intro).toBeGreaterThanOrEqual(0.6)
    const starts = ARRIVAL.map((id) => [...Array(2001).keys()].map((i) => i / 2000).find((k) => houseAt(k).fill[id] > 0)!)
    const ends = ARRIVAL.map((id) => [...Array(2001).keys()].map((i) => i / 2000).find((k) => houseAt(k).fill[id] >= 1)!)
    for (let i = 0; i < ARRIVAL.length; i++) {
      expect(starts[i]).toBeGreaterThanOrEqual(p0)
      expect(ends[i]).toBeLessThanOrEqual(p1)
      if (i > 0) {
        expect(starts[i]).toBeGreaterThan(starts[i - 1])
        expect(ends[i]).toBeGreaterThan(ends[i - 1])
        // they overlap: the next starts before the one before is whole
        expect(starts[i]).toBeLessThan(ends[i - 1])
      }
    }
    expect(ends[ends.length - 1]).toBeLessThanOrEqual(T.open.pull[0])
  })

  it("draws the cutouts' skeletons with the Pose window's own skeleton, not a copy of it", () => {
    const source = readFileSync(resolve(__dirname, '../src/opening/house.ts'), 'utf8')
    expect(source).toMatch(/import \{ JointsOverlay \} from '\.\.\/pose\/joints'/)
    expect(source).toContain('new JointsOverlay(f.rig, { over: true')
    // the keypoint skeleton (three/skeleton.ts) is no longer the loft's
    expect(source).not.toMatch(/three\/skeleton/)
  })

  it('fills its cutouts pale and its silhouettes a dark grey apart from the black cut walls', () => {
    const lum = (hex: string) => {
      const c = new THREE.Color(hex)
      return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
    }
    const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)
    const style = (cls: string) => new RegExp(`\\.${cls}\\)\\{fill:(#[0-9a-f]{6})`, 'i').exec(back)![1]
    const paper = style('paper')
    const cut = /:where\(\.poche\)\{fill:(#[0-9a-f]{6})/i.exec(back)![1]
    // the cutout a little lighter than the paper; the silhouette clearly darker than the paper, and clearly lighter
    // than the drawing's poché and its black lines
    expect(lum(CUT_FILL)).toBeGreaterThan(lum(paper))
    expect(contrast(POCHE_FILL, paper)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(POCHE_FILL, cut)).toBeGreaterThanOrEqual(3)
    expect(contrast(POCHE_FILL, '#000000')).toBeGreaterThanOrEqual(3)
  })

  it('fits the drawing in its box clear of the brief, as large as it can be', () => {
    const frame = house.frames.full
    const sizes: [number, number][] = [
      [1440, 820],
      [390, 760],
      [820, 1180],
    ]
    for (const [w, h] of sizes) {
      const pad = { top: 20, right: 24, bottom: 180, left: 24 }
      const r = fitRegion(frame, w, h, pad)
      const px = w / (r[1] - r[0])
      // one scale both ways: the drawing is not stretched
      expect(h / (r[3] - r[2])).toBeCloseTo(px, 6)
      // the frame inside the padded part of the box, touching it on one side
      const left = (frame[0] - r[0]) * px
      const right = (r[1] - frame[1]) * px
      const top = (r[3] - frame[3]) * px
      const bottom = (frame[2] - r[2]) * px
      for (const [got, want] of [
        [left, pad.left],
        [right, pad.right],
        [top, pad.top],
        [bottom, pad.bottom],
      ])
        expect(got).toBeGreaterThanOrEqual(want - 1e-6)
      expect(Math.min(left - pad.left + right - pad.right, top - pad.top + bottom - pad.bottom)).toBeLessThan(1e-6)
    }
    const a: Region = [0, 10, 0, 6]
    const b: Region = [4, 6, 2, 3.2]
    expect(mixRegion(a, b, 0)).toEqual(a)
    mixRegion(a, b, 1).forEach((v, i) => expect(v).toBeCloseTo(b[i], 9))
  })
})

describe("the loft's silhouettes: real people from v1's Render model, registered to the mannequins", () => {
  const providers = readFileSync(resolve(ROOT, 'backend/src/kinematic_entourage/render/providers.py'), 'utf8')
  const v1prompt = readFileSync(resolve(ROOT, 'backend/src/kinematic_entourage/render/prompt.py'), 'utf8')
  const age = (type: string) => new RegExp(`"${type}": "([^"]+)"`).exec(v1prompt)![1]
  const TYPE: Record<string, string> = { adult: 'adult', teen: 'teenager' }

  it('has one for each figure, made by v1 within the budget, with what the model was given beside it', () => {
    const model = /GEMINI_MODEL = "([^"]+)"/.exec(providers)![1]
    expect(Object.keys(loft.figures).sort()).toEqual(house.figures.map((f) => f.id).sort())
    for (const f of house.figures) {
      const s = loft.figures[f.id]
      expect(s.type).toBe(TYPE[f.body])
      expect(s.model).toBe(model)
      expect(s.generation).toBeGreaterThanOrEqual(1)
      expect(s.generation).toBeLessThanOrEqual(s.generations)
      // at most three generations a figure
      expect(s.generations).toBeLessThanOrEqual(3)
      expect(s.why.length).toBeGreaterThan(0)
      for (const file of ['silhouette.png', 'png', 'ref.png', 'prompt.txt']) expect(existsSync(resolve(LOFT, `${f.id}.${file}`)), `${f.id}.${file}`).toBe(true)
    }
  })

  it("tells the model only the figure's type, its pose and a plain style: never the brief's activity", () => {
    for (const f of house.figures) {
      const prompt = readFileSync(resolve(LOFT, `${f.id}.prompt.txt`), 'utf8')
      expect(prompt).toContain(age(loft.figures[f.id].type))
      expect(prompt).toContain(loft.style)
      expect(prompt).toContain('No props, furniture or objects of any kind')
      expect(prompt).toContain('pure chroma green')
      expect(prompt).not.toMatch(/\b(read|reading|book|talk|talking|chat|chatting|phone)\b/i)
    }
  })

  it('places each on its mannequin: square over its region, its lowest point on what it rests on, at its stature', () => {
    for (const f of house.figures) {
      const s = loft.figures[f.id]
      const [x0, x1, y0, y1] = s.region
      expect(x1 - x0).toBeCloseTo(y1 - y0, 3)
      expect(f.pos[0]).toBeGreaterThan(x0)
      expect(f.pos[0]).toBeLessThan(x1)
      const [bx0, bx1, by0, by1] = s.box
      const [mx0, mx1, my0, my1] = s.mannequin_box
      for (const [v, lo, hi] of [
        [bx0, x0, x1],
        [bx1, x0, x1],
        [by0, y0, y1],
        [by1, y0, y1],
      ]) {
        expect(v).toBeGreaterThan(lo)
        expect(v).toBeLessThan(hi)
      }
      // the soles (the teenager's seat) where the mannequin's are
      expect(Math.abs(by0 - my0), f.id).toBeLessThan(0.01)
      if (f.id !== 'B3') expect(Math.abs(by0 - f.pos[1]), f.id).toBeLessThan(0.02)
      // as tall as the mannequin standing, as long lying down
      if (f.id === 'B3') expect(Math.abs((bx1 - bx0) / (mx1 - mx0) - 1), f.id).toBeLessThan(0.02)
      else expect(Math.abs((by1 - by0) / (my1 - my0) - 1), f.id).toBeLessThan(0.02)
      // its outline covers the mannequin's well (the rest is clothes and hair over the mannequin's thin limbs)
      expect(s.iou, f.id).toBeGreaterThanOrEqual(0.6)
    }
  })

  it('draws each image as its registration says: the silhouette in the box given, on its square', () => {
    for (const f of house.figures) {
      const s = loft.figures[f.id]
      const { w, h, px } = readGrey(resolve(LOFT, `${f.id}.silhouette.png`))
      expect([w, h]).toEqual([loft.size, loft.size])
      let [cx0, cx1, cy0, cy1] = [w, -1, h, -1]
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
          if (px[y * w + x] > 127) {
            cx0 = Math.min(cx0, x)
            cx1 = Math.max(cx1, x + 1)
            cy0 = Math.min(cy0, y)
            cy1 = Math.max(cy1, y + 1)
          }
      const [x0, x1, , y1] = s.region
      const m = (x1 - x0) / w
      const got = [x0 + cx0 * m, x0 + cx1 * m, y1 - cy1 * m, y1 - cy0 * m]
      got.forEach((v, i) => expect(Math.abs(v - s.box[i]), `${f.id} ${i}`).toBeLessThan(1.5 * m))
      // solid inside, clear outside: a silhouette, its edge anti-aliased
      let solid = 0
      let edge = 0
      for (const v of px) {
        if (v === 255) solid++
        else if (v > 0) edge++
      }
      expect(solid).toBeGreaterThan(10 * edge)
      expect(edge).toBeGreaterThan(0)
    }
  })
})

describe('the two drawings say what they are', () => {
  it('credit their figures plainly and avoid the words the site avoids', () => {
    expect(park.note).toMatch(/drawn proposal/i)
    expect(house.note).toMatch(/posed by hand/)
    // no credit line in the picture's corner (taken out 2026-12-03: the presenter says where each drawing comes from)
    const opening = readFileSync(resolve(__dirname, '../src/story/Opening.tsx'), 'utf8')
    expect(opening).not.toContain('opening__credit')
    expect(opening).not.toContain('drawn for this page')
    // and the riverfront's drawing itself carries no text
    const parkSource = readFileSync(resolve(__dirname, '../src/opening/park.ts'), 'utf8')
    for (const t of ['Sprite', 'TextGeometry', 'CanvasTexture', 'fillText', 'FontLoader']) expect(parkSource).not.toContain(t)
    const loftText = readFileSync(resolve(LOFT, 'loft.json'), 'utf8')
    const text = [park.title, park.note, park.brief, house.title, house.note, house.brief, back, front, loftText].join('\n').toLowerCase()
    for (const w of FORBIDDEN) expect(text).not.toContain(w)
    // the loft's prompts are kept as they were sent: they ask, as v1's do, for the person "not re-centred" (where the
    // mannequin is in the square), and claim nothing
    const prompts = house.figures.map((f) => readFileSync(resolve(LOFT, `${f.id}.prompt.txt`), 'utf8').toLowerCase()).join('\n')
    for (const w of FORBIDDEN.filter((w) => w !== 'centred')) expect(prompts).not.toContain(w)
  })
})
