import * as THREE from 'three'
import type { BodyType } from '../three/body'
import { prebuild, queued } from '../three/build'
import { bodiesReady, Crowd } from '../three/crowd'
import { studioLight } from '../three/studio'

/** A body of the row (three/body.ts BODIES) drawn once from straight above, for a plan: the film's corner (shot 8)
 *  shows the wheelchair user so, the same mannequin in the same chair the lineup and Every body show (the author's ask,
 *  2026-12-10: until then an icon of a chair with the mark on it). Lit as the lineup lights it, without shadows, in
 *  greys; cropped to the body and its chair. */
export interface Overhead {
  /** a PNG of the body seen from above, facing the image's foot (the world's +z), on nothing */
  url: string
  /** m: the picture's width and height at the body's true size */
  w: number
  h: number
}

/** px a m the body is drawn at, and m round its middle the camera takes in */
export const OVERHEAD_PX = 420
const SPAN = 2

const cache = new Map<BodyType, Promise<Overhead | null>>()

/** The body `type` from above, made once (a renderer of its own for the moment it takes, then freed), when the page's
 *  builds come to it (three/build.ts `queued`, by `near`); null where WebGL is not to be had. */
export function overheadOf(type: BodyType, near?: Element | null): Promise<Overhead | null> {
  let p = cache.get(type)
  if (!p) {
    p = queued(() => draw(type), near).catch(() => null)
    cache.set(type, p)
  }
  return p
}

async function draw(type: BodyType): Promise<Overhead | null> {
  const n = Math.round(SPAN * OVERHEAD_PX)
  const canvas = document.createElement('canvas')
  canvas.width = n
  canvas.height = n
  const { renderer, env } = await prebuild(canvas, { alpha: true, preserveDrawingBuffer: true, powerPreference: 'default' })
  const scene = new THREE.Scene()
  let crowd: Crowd | null = null
  let light: ReturnType<typeof studioLight> | null = null
  try {
    // drawn at the canvas's own size (n px a side, a ratio of 1: a picture of a set size, not a view sized to a box)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.NeutralToneMapping
    renderer.setClearColor(0x000000, 0)
    light = studioLight(scene, renderer, 2, env)
    light.key.castShadow = false
    // the lineup's key, from the front left and above (sections/Lineup.tsx)
    light.key.position.set(-4, 7, 6)
    await bodiesReady([1])
    crowd = new Crowd(1, { detail: 1 })
    scene.add(crowd.group)
    crowd.add(type)
    crowd.sync(true)
    // straight down: the screen's right the world's +x, its foot +z
    const cam = new THREE.OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 0.1, 10)
    cam.position.set(0, 5, 0)
    cam.up.set(0, 0, -1)
    cam.lookAt(0, 0, 0)
    renderer.render(scene, cam)
    return crop(canvas, n)
  } finally {
    crowd?.dispose()
    light?.dispose()
    scene.environment?.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
}

/** the drawing cut to what it shows (and a px round it), in greys: each px its luminance */
function crop(src: HTMLCanvasElement, n: number): Overhead | null {
  const c = document.createElement('canvas')
  c.width = n
  c.height = n
  const g = c.getContext('2d', { willReadFrequently: true })
  if (!g) return null
  g.drawImage(src, 0, 0)
  const img = g.getImageData(0, 0, n, n)
  const d = img.data
  let [x0, y0, x1, y1] = [n, n, -1, -1]
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4
      if (d[i + 3] < 8) continue
      const v = Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2])
      d[i] = d[i + 1] = d[i + 2] = v
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  if (x1 < 0) return null
  ;[x0, y0, x1, y1] = [Math.max(0, x0 - 1), Math.max(0, y0 - 1), Math.min(n - 1, x1 + 1), Math.min(n - 1, y1 + 1)]
  const w = x1 - x0 + 1
  const h = y1 - y0 + 1
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  g.putImageData(img, 0, 0)
  out.getContext('2d')!.drawImage(c, x0, y0, w, h, 0, 0, w, h)
  return { url: out.toDataURL('image/png'), w: w / OVERHEAD_PX, h: h / OVERHEAD_PX }
}
