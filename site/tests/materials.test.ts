import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { COLOR, FINISH, GLAZE, GLAZE_ROOM, bodyMaterial, finish, glazeRoomOf, materials, setGlazeRoom } from '../src/three/materials'

/** The figures' finish (three/materials.ts): one switch between the glaze (the Pose window's, every figure's since
 *  2026-12-04) and the shared porcelain they had before, and the glaze's reflections, the softbox room each renderer
 *  makes for it (three/build.ts glazeRoom). */

/** What the material's own hook sees of a render: the renderer and the scene drawn. */
const draw = (m: THREE.Material, renderer: object, scene: THREE.Scene) =>
  m.onBeforeRender(renderer as THREE.WebGLRenderer, scene, new THREE.Camera(), new THREE.BufferGeometry(), new THREE.Object3D(), new THREE.Group())

describe('the figures’ finish', () => {
  it('is the switch’s unless the address names one', () => {
    expect(['glaze', 'porcelain']).toContain(FINISH)
    // no address here (tests run without a page): the switch's own
    expect(finish()).toBe(FINISH)
  })

  it('glazes as the Pose window first did: the porcelain fired glossier', () => {
    const { glaze, porcelain } = materials()
    expect(glaze.roughness).toBe(GLAZE.roughness)
    expect(glaze.clearcoat).toBe(GLAZE.clearcoat)
    expect(glaze.clearcoatRoughness).toBe(GLAZE.clearcoatRoughness)
    expect(glaze.sheen).toBe(GLAZE.sheen)
    expect(glaze.specularIntensity).toBe(GLAZE.specularIntensity)
    expect(glaze.roughness).toBeLessThan(porcelain.roughness)
    expect(glaze.clearcoat).toBeGreaterThan(porcelain.clearcoat)
    // the porcelain's sheen colour and its warmth kept
    expect(glaze.sheenColor.equals(porcelain.sheenColor)).toBe(true)
    // white, so each figure's own colour (COLOR.porcelain, or a crowd's) is the colour it shows
    expect(glaze.color.equals(new THREE.Color(0xffffff))).toBe(true)
    // the same features as the porcelain's, so a crowd glazed is drawn by the same shader as before
    expect(glaze.clearcoat > 0).toBe(porcelain.clearcoat > 0)
    expect(glaze.sheen > 0).toBe(porcelain.sheen > 0)
    expect(COLOR.glaze.getHexString()).toBe('efece6')
  })

  it('gives each crowd its own material, transparent so it can fade its bodies to their skeletons', () => {
    for (const f of ['glaze', 'porcelain'] as const) {
      const a = bodyMaterial(f)
      const b = bodyMaterial(f)
      expect(a).not.toBe(b)
      expect(a).not.toBe(materials()[f])
      expect(a.transparent).toBe(true)
      expect(a.roughness).toBe(materials()[f].roughness)
      expect(a.clearcoat).toBe(materials()[f].clearcoat)
      a.dispose()
      b.dispose()
    }
  })

  it('reflects the softbox room of the renderer drawing it, as strong as the scene’s own room light says', () => {
    const m = bodyMaterial('glaze')
    const room = new THREE.Texture()
    const renderer = {}
    const other = {}
    const scene = new THREE.Scene()
    scene.environmentIntensity = 0.42
    setGlazeRoom(renderer as THREE.WebGLRenderer, room)
    expect(glazeRoomOf(renderer as THREE.WebGLRenderer)).toBe(room)
    draw(m, renderer, scene)
    expect(m.envMap).toBe(room)
    // at the studio's room light, the Pose window's strength
    expect(m.envMapIntensity).toBeCloseTo(0.42 * GLAZE_ROOM, 6)
    expect(0.42 * GLAZE_ROOM).toBeCloseTo(1, 6)
    // the story's night dims it with the room
    scene.environmentIntensity = 0.14
    draw(m, renderer, scene)
    expect(m.envMapIntensity).toBeCloseTo(0.14 * GLAZE_ROOM, 6)
    // a renderer with no softbox room: the scene's own room
    draw(m, other, scene)
    expect(m.envMap).toBeNull()
    setGlazeRoom(renderer as THREE.WebGLRenderer, null)
    expect(glazeRoomOf(renderer as THREE.WebGLRenderer)).toBeNull()
    // the porcelain keeps the scene's room, as before
    const p = bodyMaterial('porcelain')
    setGlazeRoom(renderer as THREE.WebGLRenderer, room)
    draw(p, renderer, scene)
    expect(p.envMap).toBeNull()
    setGlazeRoom(renderer as THREE.WebGLRenderer, null)
    m.dispose()
    p.dispose()
    room.dispose()
  })

  it('is one switch: every crowd takes it but the matte cut-outs and the overhead mannequins, and Pose shares the glaze', () => {
    const SITE = resolve(__dirname, '..')
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
      )
    const pinned: string[] = []
    for (const f of [...files(join(SITE, 'src')), ...files(join(SITE, 'scripts'))]) {
      const source = readFileSync(f, 'utf8')
      for (const call of source.match(/new Crowd\([^\n]*/g) ?? []) {
        const at = call.match(/finish: '(\w+)'/)
        if (at) pinned.push(`${relative(SITE, f).replaceAll('\\', '/')} ${at[1]}`)
      }
    }
    // the story's generic cut-outs (flat, grey), the Render section's mannequins drawn from straight above and the
    // showcase's figures, inked over their porcelain shading (scripts/showcase_figures.ts)
    expect(pinned.sort()).toEqual([
      'scripts/prompt_mannequins.ts porcelain',
      'scripts/showcase_figures.ts porcelain',
      'src/story/stage.ts porcelain',
    ])
    // the Pose window's figure is the glaze itself, not a copy of its numbers
    const pose = readFileSync(join(SITE, 'src/pose/scene.ts'), 'utf8')
    expect(pose).toContain('materials().glaze.clone()')
    expect(pose).not.toMatch(/clearcoat\s*=/)
  })
})
