import * as THREE from 'three'
import { PALETTE } from '../palette'

/** The site's 3D palette: the paper, the ink and the six inks of styles/tokens.css (from src/palette.ts), and the
 *  materials' own neutrals. */
export const COLOR = {
  paper: new THREE.Color(PALETTE.paper),
  paperDeep: new THREE.Color('#e7e3da'),
  ink: new THREE.Color(PALETTE.ink),
  inkSoft: new THREE.Color('#3b3a37'),
  clay: new THREE.Color('#efebe4'),
  porcelain: new THREE.Color('#ece8e1'),
  // the glaze's own white, for a figure with no colour of its own (the Pose window's)
  glaze: new THREE.Color('#efece6'),
  clayShade: new THREE.Color('#d9d3c8'),
  generic: new THREE.Color('#8f8c86'),
  // sight, in signal red-orange: what a figure sees (a lit visor, a field of view, the routes seen, the eye line)
  accent: new THREE.Color(PALETTE.signal),
  visor: new THREE.Color('#1c1c21'),
  black: new THREE.Color('#000000'),
  // a plan's walls below their ink cap (story/plan3d.ts poché: the story, Perceive's window, the walk-through), and the
  // furniture under the cut: a mid grey and a lighter one, so a wall's sides stand clear of the white floor, the side
  // the sun is on lighter than the side away from it (the contrast pass of 2026-12-08: both were near white, #fbfaf7
  // and #ebe7df, and the raised walls all but vanished into the floor; only their caps read)
  wall: new THREE.Color('#aca8a0'),
  furniture: new THREE.Color('#d6d2ca'),
  // the plan's floor (its slab): white while the plan lies flat as a drawing, a step down once its walls stand, so the
  // porcelain figures and the walls' sides stand off it (the same pass)
  floor: new THREE.Color('#fbfaf6'),
  floorRaised: new THREE.Color('#eeece7'),
  // the six inks, strong for the paper and light for the night (palette.ts ROLE says what each stands for)
  cobalt: new THREE.Color(PALETTE.cobalt),
  cobaltLight: new THREE.Color(PALETTE.cobaltLight),
  signal: new THREE.Color(PALETTE.signal),
  signalLight: new THREE.Color(PALETTE.signalLight),
  marigold: new THREE.Color(PALETTE.marigold),
  marigoldDeep: new THREE.Color(PALETTE.marigoldDeep),
  jade: new THREE.Color(PALETTE.jade),
  jadeLight: new THREE.Color(PALETTE.jadeLight),
  violet: new THREE.Color(PALETTE.violet),
  violetLight: new THREE.Color(PALETTE.violetLight),
  rose: new THREE.Color(PALETTE.rose),
  roseLight: new THREE.Color(PALETTE.roseLight),
}

/** The figures' finish: the one switch (since 2026-12-04).
 *
 *  - `glaze`: the Pose window's high-gloss glaze (pose/scene.ts, since 2026-12-03) on every mannequin on the site: the
 *    porcelain fired glossier (`GLAZE`), reflecting a studio of softboxes (three/build.ts `glazeRoom`) rather than the
 *    room the rest of a scene reflects, so its highlights are crisp streaks.
 *  - `porcelain`: the shared satin porcelain every figure but the Pose window's had until then.
 *
 *  Either way each figure keeps its own colour, a crowd still fades its bodies to their skeletons, the story's generic
 *  cut-outs and the Render section's mannequins from straight above (scripts/prompt_mannequins.ts) stay porcelain, and
 *  the Pose window keeps its glaze. To change the site's finish, change `FINISH`.
 *  To compare without changing it, add `?finish=porcelain` or `?finish=glaze` to the page's address: it holds for the
 *  rest of that page's session. */
export type Finish = 'glaze' | 'porcelain'

/** the site's finish: `glaze` since 2026-12-04; `porcelain` puts the shared satin porcelain back */
export const FINISH: Finish = 'glaze'

/** the address's choice, read once when the page loads (the site's own links drop the query) */
const FINISH_FROM_URL: Finish | null = (() => {
  try {
    const q = new URLSearchParams(globalThis.location?.search ?? '').get('finish')
    return q === 'glaze' || q === 'porcelain' ? q : null
  } catch {
    return null
  }
})()

/** The finish this page draws its figures in: the address's `?finish=` if it names one, else `FINISH`. */
export function finish(): Finish {
  return FINISH_FROM_URL ?? FINISH
}

/** The glaze as the Pose window first fired it: the porcelain's roughness, clear coat and sheen made glossier. */
export const GLAZE = { roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.03, sheen: 0.1, specularIntensity: 1 } as const

/** How strongly the glaze reflects its softboxes against a scene's own room light (`scene.environmentIntensity`): at
 *  the studio's 0.42 (studio.ts), the Pose window's 1, its room's own strength; dimmed with the room, as the story's
 *  night dims it. */
export const GLAZE_ROOM = 1 / 0.42

/** each renderer's softbox room for the glaze, made with its room light (three/build.ts) */
const GLAZE_ROOMS = new WeakMap<THREE.WebGLRenderer, THREE.Texture>()

/** The glaze's room for `renderer` (`null` takes it away). */
export function setGlazeRoom(renderer: THREE.WebGLRenderer, room: THREE.Texture | null): void {
  if (room) GLAZE_ROOMS.set(renderer, room)
  else GLAZE_ROOMS.delete(renderer)
}

/** The glaze's room made for `renderer`, or `null` if it has none (the glaze then reflects the scene's own room). */
export function glazeRoomOf(renderer: THREE.WebGLRenderer): THREE.Texture | null {
  return GLAZE_ROOMS.get(renderer) ?? null
}

/** A crowd's own body material (crowd.ts), so it can fade its bodies and no other crowd's: a copy of the glaze or of
 *  the porcelain, in this page's finish unless `f` says. Its colour is white: each figure's own (COLOR.porcelain, or a
 *  crowd's) is the colour it shows. The glaze reflects the softbox room of whichever renderer draws it, looked up as
 *  it is drawn, so no scene has to hand it over and none makes one of its own. */
export function bodyMaterial(f: Finish = finish()): THREE.MeshPhysicalMaterial {
  const { glaze, porcelain } = materials()
  if (f === 'porcelain') return porcelain.clone()
  const m = glaze.clone()
  m.onBeforeRender = (renderer, scene) => {
    m.envMap = glazeRoomOf(renderer)
    m.envMapIntensity = GLAZE_ROOM * scene.environmentIntensity
  }
  return m
}

let cache: ReturnType<typeof build> | null = null

function build() {
  // a matte ceramic: soft sheen at grazing angles, a whisper of clearcoat
  const clay = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.58,
    metalness: 0,
    sheen: 0.6,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color('#ffffff'),
    clearcoat: 0.18,
    clearcoatRoughness: 0.45,
  })
  // the visor: dark, glossy glass over the eyes
  const visor = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.16,
    metalness: 0.1,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
  })
  // its glow when perceiving: unlit and added over the glass, outside tone mapping so the accent stays saturated
  const glow = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const metal = new THREE.MeshStandardMaterial({ color: '#2a2a2e', roughness: 0.32, metalness: 0.75 })
  const tyre = new THREE.MeshStandardMaterial({ color: '#17171a', roughness: 0.85, metalness: 0 })
  const fabric = new THREE.MeshStandardMaterial({ color: '#2f2f33', roughness: 0.9, metalness: 0 })
  const wood = new THREE.MeshStandardMaterial({ color: '#c9b79c', roughness: 0.7, metalness: 0 })
  // the figures' porcelain (the mannequin studies' Porcelain, after MotionBricks): a warm satin white, a little
  // sheen and clearcoat. Its colour comes from each figure (COLOR.porcelain). Transparent from the start, so a crowd
  // can fade its bodies to show the skeleton underneath (crowd.ts `setXray`) without recompiling.
  const porcelain = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.46,
    metalness: 0,
    sheen: 0.35,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color('#fff6ec'),
    clearcoat: 0.32,
    clearcoatRoughness: 0.32,
    transparent: true,
  })
  // the glaze (`FINISH`): the porcelain fired glossier, still transparent from the start for a crowd's fading
  const glaze = porcelain.clone()
  Object.assign(glaze, GLAZE)
  return { clay, visor, glow, metal, tyre, fabric, wood, porcelain, glaze }
}

export function materials() {
  cache ??= build()
  return cache
}
