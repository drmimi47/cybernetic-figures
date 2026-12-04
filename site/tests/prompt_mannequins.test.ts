/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { BODY_OF, placed, poseAs, standOf, type Household, type Member } from '../src/render/household'
import { BODIES } from '../src/three/body'
import { kitAt, placePart, type Attach } from '../src/three/kit'
import { applyPose } from '../src/three/poses'
import { Rig, type Joint } from '../src/three/rig'

/** The home page's Render section (sections/RenderPrompt.tsx) wipes from the site's own mannequin, posed for each
 *  figure, to the person v1's Render stage returned for it. The mannequin's pictures and the parts marked on them are
 *  drawn offline (scripts/export_prompt_mannequins.mjs: public/renders/lay/<key>.png, lay.json); these tests hold
 *  them to the section's figures, to the site's own pose of each, and to the renders they wipe to. */

const read = (rel: string) => readFileSync(resolve(__dirname, '..', rel))
const json = <T>(rel: string) => JSON.parse(read(rel).toString('utf8')) as T

interface Mark {
  u?: number
  v?: number
  seen: boolean
}
interface Lay {
  figures: {
    key: string
    image: string
    size: number
    half: number
    row: number
    dots: Record<string, { u: number; v: number }>
    fit: { lay: number; v1: number }
  }[]
}
const prompts = json<{ figures: { key: string; marks: Record<string, Mark> }[] }>('public/data/render_prompts.json')
const household = json<Household>('public/data/household.json')
const lay = json<Lay>('public/renders/lay/lay.json')
const memberOf = (key: string) => household.people.find((p) => p.render === key) as Member

/** the renders' grid, px: each render is 768 px a side, as v1's Render stage writes it */
const GRID = 768
/** v1's key on chroma green (backend render/chroma.py): a pixel is the figure's where its greenness is under the
 *  middle of the key's soft edge, 0.3 to 0.65 of the background's */
const KEY_EDGE = (0.3 + 0.65) / 2
/** the least overlap from above with its render, per figure (0.897, 0.823, 0.805 when drawn; v1's own mannequin as
 *  sent: 0.849, 0.706, 0.733) */
const LEAST: Record<string, number> = {
  '248d60ed0d3a28af8c8cd1ef': 0.88,
  '0e5eeee01bb481a2996b3956': 0.81,
  '9ed233111508a742e5fc4057': 0.79,
}

/** An 8-bit RGB or RGBA PNG as its width, height and RGBA bytes. */
function readPng(buf: Buffer): { w: number; h: number; rgba: Uint8Array; alpha: boolean } {
  let at = 8
  let w = 0
  let h = 0
  let ch = 0
  const idat: Buffer[] = []
  while (at < buf.length) {
    const len = buf.readUInt32BE(at)
    const type = buf.toString('latin1', at + 4, at + 8)
    const body = buf.subarray(at + 8, at + 8 + len)
    if (type === 'IHDR') {
      w = body.readUInt32BE(0)
      h = body.readUInt32BE(4)
      ch = ({ 2: 3, 6: 4 } as Record<number, number>)[body[9]] ?? 0
      if (body[8] !== 8 || !ch || body[12] !== 0) throw new Error('not an 8-bit RGB(A) PNG')
    } else if (type === 'IDAT') idat.push(body)
    at += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat))
  const row = w * ch
  const px = new Uint8Array(row * h)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)]
    for (let x = 0; x < row; x++) {
      const v = raw[y * (row + 1) + 1 + x]
      const a = x >= ch ? px[y * row + x - ch] : 0
      const b = y > 0 ? px[(y - 1) * row + x] : 0
      const c = x >= ch && y > 0 ? px[(y - 1) * row + x - ch] : 0
      const p = a + b - c
      const pa = Math.abs(p - a)
      const pb = Math.abs(p - b)
      const pc = Math.abs(p - c)
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      px[y * row + x] = (v + [0, a, b, (a + b) >> 1, paeth][f]) & 255
    }
  }
  const rgba = new Uint8Array(w * h * 4)
  for (let k = 0; k < w * h; k++) {
    for (let c = 0; c < 3; c++) rgba[4 * k + c] = px[k * ch + c]
    rgba[4 * k + 3] = ch === 4 ? px[k * ch + 3] : 255
  }
  return { w, h, rgba, alpha: ch === 4 }
}

/** A cover (0..1 per pixel, w px a side) sampled onto an n px grid at each pixel's centre and cut at a half. */
function onGrid(cover: Float32Array, w: number, n: number): Uint8Array {
  const out = new Uint8Array(n * n)
  const s = w / n
  const at = (x: number, y: number) => cover[y * w + x]
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const fx = Math.min(w - 1, Math.max(0, (x + 0.5) * s - 0.5))
      const fy = Math.min(w - 1, Math.max(0, (y + 0.5) * s - 0.5))
      const x0 = Math.floor(fx)
      const y0 = Math.floor(fy)
      const x1 = Math.min(w - 1, x0 + 1)
      const y1 = Math.min(w - 1, y0 + 1)
      const tx = fx - x0
      const ty = fy - y0
      const c = (1 - ty) * ((1 - tx) * at(x0, y0) + tx * at(x1, y0)) + ty * ((1 - tx) * at(x0, y1) + tx * at(x1, y1))
      out[y * n + x] = c > 0.5 ? 1 : 0
    }
  return out
}
const alphaOf = (p: { w: number; h: number; rgba: Uint8Array }) => Float32Array.from({ length: p.w * p.h }, (_, k) => p.rgba[4 * k + 3] / 255)
/** v1's own mannequin as sent, keyed out of its green as v1 keys a render */
function keyed(p: { w: number; h: number; rgba: Uint8Array }): Float32Array {
  const { w, h, rgba } = p
  const border: number[] = []
  for (let i = 0; i < w; i++) border.push(i, (h - 1) * w + i)
  for (let j = 0; j < h; j++) border.push(j * w, j * w + w - 1)
  const med = (c: number) => {
    const s = border.map((k) => rgba[4 * k + c]).sort((a, b) => a - b)
    return s[s.length >> 1] / 255
  }
  const [r, g, b] = [med(0), med(1), med(2)]
  const bg = g - Math.max(r, b)
  expect(bg, 'sent on chroma green').toBeGreaterThan(0.25)
  return Float32Array.from({ length: w * h }, (_, k) => ((rgba[4 * k + 1] - Math.max(rgba[4 * k], rgba[4 * k + 2])) / 255 / bg < KEY_EDGE ? 1 : 0))
}
function iou(a: Uint8Array, b: Uint8Array): number {
  let both = 0
  let either = 0
  for (let k = 0; k < a.length; k++) {
    both += a[k] & b[k]
    either += a[k] | b[k]
  }
  return both / either
}

/** Mark the pixels of an n x n mask whose centres fall in triangle (i, j, k) of `uv` (pixel coordinates, pairs). */
function fill(mask: Uint8Array, n: number, uv: number[], i: number, j: number, k: number) {
  const [ax, ay, bx, by, cx, cy] = [uv[2 * i], uv[2 * i + 1], uv[2 * j], uv[2 * j + 1], uv[2 * k], uv[2 * k + 1]]
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
  if (Math.abs(area) < 1e-12) return
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)))
  const x1 = Math.min(n - 1, Math.ceil(Math.max(ax, bx, cx)))
  const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)))
  const y1 = Math.min(n - 1, Math.ceil(Math.max(ay, by, cy)))
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5
      const py = y + 0.5
      const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area
      const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area
      if (w0 >= -1e-6 && w1 >= -1e-6 && 1 - w0 - w1 >= -1e-6) mask[y * n + x] = 1
    }
  }
}

/** The member's lay figure, posed as the site poses it, from straight above in its render's square (n px a side, the
 *  figure's front up, its left on the left): the parts `which` picks, as a mask; and where a joint falls, in %. */
function fromAbove(m: Member) {
  const kit = kitAt(1, 'lay')
  const rig = new Rig(BODIES[BODY_OF[m.type]])
  applyPose(rig, poseAs(m, rig))
  rig.update()
  const st = standOf(m)
  const M = new THREE.Matrix4()
  const v = new THREE.Vector3()
  return {
    mask(n: number, which: (a: Attach) => boolean = (a) => a.part !== 'glow') {
      const out = new Uint8Array(n * n)
      const px = (2 * m.half) / n
      for (const a of kit.attach) {
        if (!which(a)) continue
        const g = kit.parts[a.part]
        const p = g.getAttribute('position')
        placePart('lay', rig, a, M)
        const uv: number[] = []
        for (let i = 0; i < p.count; i++) {
          placed(st, v.fromBufferAttribute(p, i).applyMatrix4(M), v)
          uv.push((m.half - v.x) / px, (m.half - v.z) / px)
        }
        const index = g.index ? Array.from(g.index.array) : Array.from({ length: p.count }, (_, i) => i)
        for (let t = 0; t < index.length; t += 3) fill(out, n, uv, index[t], index[t + 1], index[t + 2])
      }
      return out
    },
    joint(j: Joint) {
      placed(st, v.setFromMatrixPosition(rig.j[j].matrixWorld), v)
      return { u: (100 * (m.half - v.x)) / (2 * m.half), v: (100 * (m.half - v.z)) / (2 * m.half) }
    },
  }
}

/** each part the prompt can place: the end's own shape on the lay figure (three/kit.ts LAY_ATTACH), or the joint */
const PART_OF: Record<string, [string | null, Joint]> = {
  head: ['head', 'head'],
  l_hand: ['hand', 'wristL'],
  r_hand: ['hand', 'wristR'],
  l_elbow: [null, 'elbowL'],
  r_elbow: [null, 'elbowR'],
  l_knee: [null, 'kneeL'],
  r_knee: [null, 'kneeR'],
  l_foot: ['foot', 'ankleL'],
  r_foot: ['foot', 'ankleR'],
}

describe("the Render section's mannequins (public/renders/lay/)", () => {
  it('draws one for each figure the section shows, in its render square', () => {
    expect(lay.figures.map((f) => f.key)).toEqual(prompts.figures.map((f) => f.key))
    for (const f of lay.figures) {
      const m = memberOf(f.key)
      expect(m, f.key).toBeDefined()
      expect(f.row).toBe(m.row)
      expect(f.half).toBe(m.half)
      expect(f.image).toBe(`/renders/lay/${f.key}.png`)
      const file = resolve(__dirname, `../public${f.image}`)
      expect(existsSync(file), f.image).toBe(true)
      const pic = readPng(readFileSync(file))
      expect([pic.w, pic.h, pic.alpha]).toEqual([f.size, f.size, true])
      // no ground: clear at the corners, the figure alone
      for (const k of [0, pic.w - 1, (pic.h - 1) * pic.w, pic.w * pic.h - 1]) expect(pic.rgba[4 * k + 3]).toBe(0)
    }
  })

  it("is the figure as the site poses it now (household.json's adjustments): re-run the export when they change", () => {
    const N = 512
    for (const f of lay.figures) {
      const pic = readPng(read(`public${f.image}`))
      const drawn = onGrid(alphaOf(pic), pic.w, N)
      // 0.9996 when drawn; the poses the section's figures had before 2026-12-03's refit give 0.95 to 0.98
      expect(iou(drawn, fromAbove(memberOf(f.key)).mask(N)), f.key).toBeGreaterThan(0.995)
    }
  })

  it("lies on the person it wipes to: from above, its outline overlaps the render's more than v1's own mannequin's", () => {
    for (const f of lay.figures) {
      const render = readPng(read(`public/renders/${f.key}.png`))
      expect(render.w).toBe(GRID)
      const person = onGrid(alphaOf(render), GRID, GRID)
      const pic = readPng(read(`public${f.image}`))
      const fit = iou(onGrid(alphaOf(pic), pic.w, GRID), person)
      const sent = readPng(read(`public/renders/${f.key}.ref1.png`))
      const v1 = iou(onGrid(keyed(sent), sent.w, GRID), person)
      expect(fit, f.key).toBeGreaterThanOrEqual(LEAST[f.key])
      expect(fit - v1, `${f.key} over v1's as sent`).toBeGreaterThan(0.04)
      // as lay.json states it
      expect(fit).toBeCloseTo(f.fit.lay, 3)
      expect(v1).toBeCloseTo(f.fit.v1, 3)
    }
  })

  it('marks each part the prompt places where it is on the mannequin, and there on the person too', () => {
    for (const f of lay.figures) {
      const fig = prompts.figures.find((p) => p.key === f.key)!
      const placedBy = Object.keys(fig.marks).filter((k) => fig.marks[k].seen)
      // every part the prompt places, and only those
      expect(Object.keys(f.dots).sort(), f.key).toEqual(placedBy.sort())
      const m = memberOf(f.key)
      const view = fromAbove(m)
      const pic = readPng(read(`public${f.image}`))
      const render = readPng(read(`public/renders/${f.key}.png`))
      for (const [name, at] of Object.entries(f.dots)) {
        const who = `${f.key} ${name}`
        const [part, joint] = PART_OF[name]
        if (part) {
          // a head, a hand or a foot: within that part's own outline from above
          const own = view.mask(f.size, (a) => a.part === part && a.joint === joint)
          const x = Math.floor((at.u / 100) * f.size)
          const y = Math.floor((at.v / 100) * f.size)
          expect(own[y * f.size + x], who).toBe(1)
        } else {
          // an elbow or a knee: on its joint
          const j = view.joint(joint)
          expect(Math.hypot(j.u - at.u, j.v - at.v), who).toBeLessThan(0.1)
        }
        // on the mannequin as drawn
        const X = Math.floor((at.u / 100) * pic.w)
        const Y = Math.floor((at.v / 100) * pic.h)
        expect(pic.rgba[4 * (Y * pic.w + X) + 3], who).toBeGreaterThan(200)
        // on the render's person: opaque within 0.5% of the picture
        const r = Math.round(0.005 * GRID)
        const cx = Math.floor((at.u / 100) * GRID)
        const cy = Math.floor((at.v / 100) * GRID)
        let on = false
        for (let dy = -r; dy <= r && !on; dy++)
          for (let dx = -r; dx <= r && !on; dx++) on = dx * dx + dy * dy <= r * r && render.rgba[4 * ((cy + dy) * GRID + cx + dx) + 3] > 127
        expect(on, `${who} on the person`).toBe(true)
        // the part the prompt places: near where v1's mannequin had it (a foot's mark there takes in the part of it
        // under the body, which the camera above does not see)
        const mark = fig.marks[name]
        expect(Math.hypot(at.u - mark.u!, at.v - mark.v!), who).toBeLessThan(10)
      }
    }
  })
})
