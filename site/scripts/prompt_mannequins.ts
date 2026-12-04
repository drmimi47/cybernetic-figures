/** Dev only (scripts/prompt_mannequins.html, driven by scripts/export_prompt_mannequins.mjs in headless Chrome): the
 *  site's mannequin, the lay figure, for each of the Render section's figures (sections/RenderPrompt.tsx), posed and
 *  laid as the Plugins section's Render window lays it on that figure's render (render/household.ts `poseAs`,
 *  `standOf`; render/scene.ts), drawn from straight above in the render's own square: 2 * half m across, the body's
 *  spot at the middle, its front up the image and its left on the image's left. The porcelain and its glaze colour are
 *  the Render window's (three/crowd.ts, render/scene.ts PORCELAIN), and so is its studio light (three/studio.ts), but
 *  for the key: from the picture's upper left, a little lower and stronger, with less fill, and casting soft shadows
 *  on the figure itself, so the porcelain keeps its form on the section's paper beside the render's person. Transparent
 *  round the figure: no floor, and no shadow on one. `window.shoot` returns the picture as a PNG data URL. */
import * as THREE from 'three'
import { BODY_OF, poseAs, standOf, type Household, type Member } from '../src/render/household'
import { PORCELAIN } from '../src/render/scene'
import { bodiesReady, Crowd, type Figure } from '../src/three/crowd'
import { studioLight } from '../src/three/studio'

export interface ShotOptions {
  /** px, the picture's side */
  size?: number
  /** drawn this many times larger and scaled down, for clean edges */
  over?: number
  /** the key light's direction in the picture: toward its left, toward the viewer, toward its top */
  key?: [number, number, number]
  keyIntensity?: number
  hemi?: number
  env?: number
  /** the key light's shadows on the figure itself (on unless false) */
  shadows?: boolean
}

/** the key light, in the picture: from its upper left, high */
const KEY: [number, number, number] = [0.55, 0.7, 0.45]

declare global {
  interface Window {
    shoot?: (key: string, opts?: ShotOptions) => Promise<string>
    shotError?: string
  }
}

async function main() {
  const household = (await fetch('/data/household.json').then((r) => r.json())) as Household
  const canvas = document.getElementById('gl') as HTMLCanvasElement
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.setClearColor(0x000000, 0)
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  const scene = new THREE.Scene()
  // the studio's light (its key set for each picture in `shoot`)
  const light = studioLight(scene, renderer, 1.2)
  await bodiesReady([1], 'lay')
  // the satin porcelain, not the site's glaze: from straight above, under this key, the glaze only darkens the figure
  // and dots its crown with specks (tried 2026-12-04: the same silhouettes and fits)
  const crowd = new Crowd(household.people.length, { detail: 1, body: 'lay', finish: 'porcelain' })
  scene.add(crowd.group)
  const figs = new Map<string, { m: Member; f: Figure; scale: number }>()
  for (const m of household.people) {
    const f = crowd.add(BODY_OF[m.type])
    f.setPose('stand', 0)
    poseAs(m, f.rig, f.pose)
    // on its spot as its stand says, the spot at the origin, facing +z (render/scene.ts, its heading 0)
    const st = standOf(m)
    f.pos.set(st.x, 0, st.z)
    f.heading = st.turn
    f.color.copy(PORCELAIN)
    f.appear = 0
    figs.set(m.render, { m, f, scale: st.scale })
  }
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20)
  // straight down, the figure's front (+z) up the picture: its right then is -x, the figure's left on the left
  camera.position.set(0, 10, 0)
  camera.up.set(0, 0, 1)
  camera.lookAt(0, 0, 0)

  window.shoot = async (key, opts = {}) => {
    const it = figs.get(key)
    if (!it) throw new Error(`no member renders ${key}`)
    const size = opts.size ?? 1024
    const over = opts.over ?? 2
    for (const { f } of figs.values()) {
      f.appear = 0
      f.dirty = true
    }
    it.f.appear = it.scale
    it.f.dirty = true
    crowd.sync(true)
    const half = it.m.half
    camera.left = -half
    camera.right = half
    camera.top = half
    camera.bottom = -half
    camera.updateProjectionMatrix()
    const [kx, ky, kz] = opts.key ?? KEY
    light.key.position.copy(new THREE.Vector3(kx, ky, kz).normalize().multiplyScalar(8))
    light.key.target.position.set(0, 0, 0)
    light.key.intensity = opts.keyIntensity ?? 3.4
    light.hemi.intensity = opts.hemi ?? 0.2
    scene.environmentIntensity = opts.env ?? 0.22
    light.rim.position.set(-4, 3, -5)
    renderer.shadowMap.enabled = opts.shadows ?? true
    renderer.shadowMap.needsUpdate = true
    light.key.shadow.camera.left = -half
    light.key.shadow.camera.right = half
    light.key.shadow.camera.top = half
    light.key.shadow.camera.bottom = -half
    light.key.shadow.camera.near = 1
    light.key.shadow.camera.far = 16
    light.key.shadow.camera.updateProjectionMatrix()
    renderer.setSize(size * over, size * over, false)
    renderer.render(scene, camera)
    // scaled down onto a plain canvas, for its edges
    const out = document.createElement('canvas')
    out.width = size
    out.height = size
    const g = out.getContext('2d')!
    g.imageSmoothingEnabled = true
    g.imageSmoothingQuality = 'high'
    g.drawImage(renderer.domElement, 0, 0, size, size)
    return out.toDataURL('image/png')
  }
}

main().catch((e: unknown) => {
  window.shotError = String((e as Error)?.stack ?? e)
})
