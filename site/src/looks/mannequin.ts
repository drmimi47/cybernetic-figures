import * as THREE from 'three'
import { BODIES, type BodyType } from '../three/body'
import { Figure } from '../three/crowd'
import { COLOR } from '../three/materials'
import { applyPose } from '../three/poses'
import { CLASSIC_ATTACH } from '../three/kit'
import type { Joint } from '../three/rig'
import type { PartName } from '../three/shapes'
import { outlineMaterial, type Kit, type MatSet } from './looks'

/** One of the site's figures (three/crowd.ts `Figure`: rig, pose easing, walk cycle) drawn as plain meshes in a
 *  study's look. `update` does what `Crowd.write` does for an instanced figure. */

interface Item {
  obj: THREE.Mesh
  joint: Joint
  scale: THREE.Vector3
}

const outlines = new Map<string, THREE.ShaderMaterial>()
function outlineFor(kit: Kit) {
  const key = `${kit.outlineColor.getHexString()}:${kit.outline}`
  let m = outlines.get(key)
  if (!m) {
    m = outlineMaterial(kit.outlineColor, kit.outline)
    outlines.set(key, m)
  }
  return m
}

export class Mannequin {
  readonly fig: Figure
  readonly group = new THREE.Group()
  readonly mats: MatSet
  private readonly items: Item[] = []
  private readonly glows: THREE.Mesh[] = []
  private readonly chair: THREE.Mesh[] = []
  private readonly cane: THREE.Mesh[] = []
  private seat: THREE.Mesh[] = []
  private readonly e = new THREE.Euler()
  private readonly q = new THREE.Quaternion()
  private readonly m4 = new THREE.Matrix4()
  private readonly s4 = new THREE.Matrix4()
  private readonly v = new THREE.Vector3()
  private readonly sv = new THREE.Vector3()
  /** draw a seat under a seated figure */
  seated = false

  constructor(kit: Kit, type: BodyType, opts: { ghost?: THREE.Material } = {}) {
    const body = BODIES[type]
    this.fig = new Figure(0, body)
    this.mats = kit.mats()
    const outline = kit.outline > 0 && !opts.ghost ? outlineFor(kit) : null
    const rig = this.fig.rig
    const add = (geom: THREE.BufferGeometry, mat: THREE.Material, joint: Joint, scale: THREE.Vector3, opt: { shadow?: boolean; line?: boolean } = {}) => {
      const mesh = new THREE.Mesh(geom, opts.ghost ?? mat)
      mesh.matrixAutoUpdate = false
      mesh.castShadow = (opt.shadow ?? true) && !opts.ghost
      mesh.receiveShadow = !opts.ghost
      this.group.add(mesh)
      this.items.push({ obj: mesh, joint, scale })
      if (outline && opt.line !== false) {
        const hull = new THREE.Mesh(geom, outline)
        hull.matrixAutoUpdate = false
        this.group.add(hull)
        this.items.push({ obj: hull, joint, scale })
      }
      return mesh
    }
    // the studies are of the earlier body's parts, sized as it was (rig.ts `classic`)
    for (const at of CLASSIC_ATTACH) {
      const part = at.part as PartName
      const sc = rig.classic[part]
      if (at.part === 'glow') {
        const glow = new THREE.Mesh(kit.geom.glow, this.mats.glow)
        glow.matrixAutoUpdate = false
        glow.renderOrder = 5
        glow.visible = false
        this.group.add(glow)
        this.items.push({ obj: glow, joint: at.joint, scale: sc })
        this.glows.push(glow)
        continue
      }
      const mat = this.mats.part[part]
      if (!mat) continue
      if (opts.ghost && at.part === 'visor') continue
      add(kit.geom[part], mat, at.joint, sc, { shadow: at.part !== 'visor', line: at.part !== 'visor' })
    }
    for (const x of this.mats.extras) {
      const sc = typeof x.scale === 'number' ? new THREE.Vector3().setScalar(x.scale * body.girth * rig.s) : rig.classic[x.scale]
      add(x.geom, x.mat, x.joint, sc, { line: x.outline ?? false })
    }
    if (type === 'wheelchair') {
      const geoms = [kit.chair.metal, kit.chair.tyre, kit.chair.fabric]
      geoms.forEach((g, i) => this.chair.push(this.prop(g, this.mats.chair[i], opts.ghost, outline && i === 2 ? outline : null)))
    }
    if (type === 'elderly') {
      const geoms = [kit.cane.wood, kit.cane.tip]
      geoms.forEach((g, i) => this.cane.push(this.prop(g, this.mats.cane[i], opts.ghost, null)))
    }
    if (!opts.ghost) this.seat = [this.prop(kit.seat, this.mats.seat, undefined, outline)]
  }

  private prop(g: THREE.BufferGeometry, mat: THREE.Material, ghost: THREE.Material | undefined, outline: THREE.Material | null) {
    const mesh = new THREE.Mesh(g, ghost ?? mat)
    mesh.matrixAutoUpdate = false
    mesh.castShadow = !ghost
    mesh.receiveShadow = !ghost
    mesh.visible = false
    this.group.add(mesh)
    if (outline) {
      const hull = new THREE.Mesh(g, outline)
      hull.matrixAutoUpdate = false
      hull.visible = false
      mesh.add(hull)
    }
    return mesh
  }

  /** Pose the meshes from the figure's state (after `fig.tick`). */
  update() {
    const f = this.fig
    const rig = f.rig
    const root = rig.j.root
    root.position.copy(f.pos)
    root.rotation.set(0, f.heading, 0)
    root.scale.set(1, 1, 1)
    applyPose(rig, f.pose)
    if (f.look.yaw !== 0 || f.look.pitch !== 0) {
      this.e.set(0, f.look.yaw * 0.18, 0, 'YXZ')
      rig.j.spine.quaternion.multiply(this.q.setFromEuler(this.e))
      this.e.set(f.look.pitch * 0.4, f.look.yaw * 0.32, 0, 'YXZ')
      rig.j.neck.quaternion.multiply(this.q.setFromEuler(this.e))
      this.e.set(f.look.pitch * 0.6, f.look.yaw * 0.5, 0, 'YXZ')
      rig.j.head.quaternion.multiply(this.q.setFromEuler(this.e))
    }
    rig.update()
    for (const it of this.items) {
      this.s4.makeScale(it.scale.x, it.scale.y, it.scale.z)
      it.obj.matrix.multiplyMatrices(rig.j[it.joint].matrixWorld, this.s4)
      it.obj.matrixWorldNeedsUpdate = true
    }
    for (const g of this.glows) g.visible = f.glow > 0.002
    // additive: black adds nothing, so the glow is the accent scaled (crowd.ts); laid over: the accent faded in
    if (this.mats.glow.blending === THREE.AdditiveBlending) this.mats.glow.color.copy(COLOR.accent).multiplyScalar(f.glow * 1.25)
    else this.mats.glow.opacity = f.glow
    this.e.set(0, f.heading, 0)
    this.q.setFromEuler(this.e)
    // the wheelchair under a wheelchair user, the cane in an elderly figure's right hand, a seat under a sitter
    if (this.chair.length) {
      this.m4.compose(f.pos, this.q, this.sv.set(1, 1, 1))
      for (const m of this.chair) this.place(m, this.m4, true)
    }
    if (this.cane.length) {
      const on = f.poseName === 'cane'
      if (on) {
        this.v.set(0, -0.06 * rig.s, 0.01).applyMatrix4(rig.j.wristR.matrixWorld)
        this.m4.compose(this.v, this.q, this.sv.set(1, Math.max(1e-3, this.v.y - f.pos.y), 1))
      }
      for (const m of this.cane) this.place(m, this.m4, on)
    }
    for (const m of this.seat) {
      const on = this.seated && f.body.type !== 'wheelchair' && f.pose.lieK === 0
      if (on) {
        // under the hips, at the pose's seat height (0.46 m)
        this.v.set(0, 0, 0).applyMatrix4(rig.j.hipL.matrixWorld)
        const hipZ = this.v.clone().sub(f.pos).applyAxisAngle(new THREE.Vector3(0, 1, 0), -f.heading).z
        this.v.set(0, 0, hipZ + 0.1).applyAxisAngle(new THREE.Vector3(0, 1, 0), f.heading).add(f.pos)
        this.m4.compose(this.v, this.q, this.sv.set(1, 1, 1))
      }
      this.place(m, this.m4, on)
    }
  }

  private place(m: THREE.Mesh, mat: THREE.Matrix4, on: boolean) {
    m.visible = on
    for (const c of m.children) c.visible = on
    if (!on) return
    m.matrix.copy(mat)
    m.matrixWorldNeedsUpdate = true
    for (const c of m.children) c.matrixWorldNeedsUpdate = true
  }

  /** The figure's eyes' height now (m), for the contour look's eye line. */
  eyeY() {
    return this.fig.rig.eyeWorld(this.v).y
  }

  dispose() {
    for (const m of [this.mats.glow]) m.dispose()
  }
}
