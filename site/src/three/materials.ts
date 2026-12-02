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
  clayShade: new THREE.Color('#d9d3c8'),
  generic: new THREE.Color('#8f8c86'),
  // sight, in signal red-orange: what a figure sees (a lit visor, a field of view, the routes seen, the eye line)
  accent: new THREE.Color(PALETTE.signal),
  visor: new THREE.Color('#1c1c21'),
  black: new THREE.Color('#000000'),
  wall: new THREE.Color('#fbfaf7'),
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
  return { clay, visor, glow, metal, tyre, fabric, wood, porcelain }
}

export function materials() {
  cache ??= build()
  return cache
}
