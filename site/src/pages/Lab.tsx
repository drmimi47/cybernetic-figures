import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Crowd } from '../three/crowd'
import { COLOR } from '../three/materials'
import type { PoseName } from '../three/poses'
import { fitToBox, loopWhileVisible, makeRenderer, mountCanvas, shadowFloor, studioLight } from '../three/studio'

/** /lab: every body and every pose side by side, to tune the mannequins. Not linked from the site.
 *  ?close frames the lineup closely. */
export default function Lab() {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const mount = mountCanvas(host.current!, 'lab__canvas')
    const canvas = mount.canvas
    const renderer = makeRenderer(canvas)
    const scene = new THREE.Scene()
    scene.background = COLOR.paper.clone()
    const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200)
    const params = new URLSearchParams(window.location.search)
    const close = params.has('close')
    const side = params.has('side')
    camera.position.set(close ? 0.6 : 2.5, close ? 1.6 : 3.2, close ? 4.2 : 13)
    const controls = new OrbitControls(camera, canvas)
    controls.target.set(close ? -0.4 : 0, close ? 1.0 : 0.8, close ? 1.2 : 0)
    controls.enableDamping = true
    const light = studioLight(scene, renderer, 8)
    scene.add(shadowFloor(60, 0.18))
    const crowd = new Crowd(40)
    scene.add(crowd.group)
    // row 1: the bodies
    const lineup = [
      ['child', 'stand'],
      ['teen', 'stand'],
      ['adult', 'stand'],
      ['elderly', 'cane'],
      ['wheelchair', 'wheel'],
    ] as const
    lineup.forEach(([type, pose], i) => {
      const f = crowd.add(type)
      f.pos.set((i - 2) * 1.05, 0, 1.2)
      if (params.has('back')) f.appear = 0
      f.setPose(pose, 0)
      if (type === 'adult') f.glow = 1
    })
    // row 2: the context poses (?side turns them to show their profiles)
    const poses: PoseName[] = ['walk', 'chart', 'talk', 'phone', 'behind', 'desk', 'sit', 'sitRead', 'reach', 'lie']
    poses.forEach((p, i) => {
      const f = crowd.add(p === 'lie' ? 'elderly' : 'adult')
      f.pos.set((i - (poses.length - 1) / 2) * 1.1, 0, -1.2)
      f.setPose(p, 0)
      if (p === 'lie') f.heading = Math.PI / 2
      else if (side) f.heading = Math.PI / 2
      else if (params.has('back')) f.heading = Math.PI
    })
    const kid = crowd.add('child')
    kid.pos.set(4.8, 0, 1.2)
    kid.setPose('play', 0)
    crowd.sync(true)
    const stopFit = fitToBox(canvas, renderer, camera)
    const stop = loopWhileVisible(canvas, (dt) => {
      crowd.tick(dt)
      crowd.sync()
      controls.update()
      renderer.render(scene, camera)
    })
    return () => {
      stop()
      stopFit()
      controls.dispose()
      light.dispose()
      crowd.dispose()
      mount.release(renderer)
    }
  }, [])
  return (
    <main style={{ height: '100vh', display: 'grid', gridTemplateRows: 'auto 1fr' }}>
      <header style={{ padding: '14px 20px', display: 'flex', gap: 24, alignItems: 'baseline' }}>
        <span className="label" style={{ color: 'var(--ink)' }}>
          Lab
        </span>
        <span className="label">Bodies: child, teen, adult, elderly, wheelchair user</span>
        <span className="label">Poses: walk, chart, talk, phone, behind, desk, sit, read, reach, lie</span>
      </header>
      <div ref={host} style={{ position: 'relative' }}>
        <style>{'.lab__canvas{position:absolute;inset:0;width:100%;height:100%}'}</style>
      </div>
    </main>
  )
}
