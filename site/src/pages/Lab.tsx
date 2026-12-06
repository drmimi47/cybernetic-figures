import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { BodyType } from '../three/body'
import { Crowd } from '../three/crowd'
import { COLOR } from '../three/materials'
import type { PoseName } from '../three/poses'
import { fitToBox, loopWhileVisible, makeRenderer, mountCanvas, shadowFloor, studioLight } from '../three/studio'
import { withCommand } from '../zoom'

/** /lab: every body and every pose side by side, to tune the mannequins. Not linked from the site.
 *  ?close frames the lineup closely; ?side turns the poses to their profiles; ?back shows them from behind.
 *
 *  ?pair compares the two bodies (three/bodyStyle.ts): each figure drawn classic (left) and lay (right), side by side.
 *  With it, ?row=bodies (the five types), poses (the context poses) or play (the child's crouch and lying);
 *  ?view=front, side, back, top or three (a three-quarter view from above), drawn in parallel projection except three;
 *  ?d= the detail level (1 for close-ups, 0.42 a crowd's, 0.14 the park's far figures); ?xray shows the skeletons;
 *  ?type= one body alone, large (?pose= its pose, stand if none). */
export default function Lab() {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const mount = mountCanvas(host.current!, 'lab__canvas')
    const canvas = mount.canvas
    const renderer = makeRenderer(canvas)
    const scene = new THREE.Scene()
    scene.background = COLOR.paper.clone()
    const params = new URLSearchParams(window.location.search)
    const pair = params.has('pair')
    const view = params.get('view') ?? 'three'
    const ortho = pair && view !== 'three'
    const persp = new THREE.PerspectiveCamera(24, 1, 0.1, 200)
    const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200)
    const camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = ortho ? flat : persp
    const close = params.has('close')
    const side = params.has('side')
    camera.position.set(close ? 0.6 : 2.5, close ? 1.6 : 3.2, close ? 4.2 : 13)
    const controls = new OrbitControls(camera, canvas)
    controls.target.set(close ? -0.4 : 0, close ? 1.0 : 0.8, close ? 1.2 : 0)
    controls.enableDamping = true
    // Ctrl + wheel (a trackpad's pinch) zooms the page, not the camera: stopped on the host, before the controls'
    // own listener on the canvas would prevent it
    const box = host.current!
    const pageZoom = (e: WheelEvent) => {
      if (withCommand(e)) e.stopPropagation()
    }
    box.addEventListener('wheel', pageZoom, { capture: true })
    const light = studioLight(scene, renderer, 8)
    scene.add(shadowFloor(60, 0.18))
    const crowds: Crowd[] = []
    let frame: (w: number, h: number) => void = () => {}

    if (!pair) {
      const crowd = new Crowd(40)
      crowds.push(crowd)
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
      const poses: PoseName[] = ['walk', 'chart', 'talk', 'phone', 'behind', 'desk', 'sit', 'sitRead', 'reach', 'armsUp', 'lie']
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
    } else {
      const detail = Number(params.get('d') ?? 1)
      const classic = new Crowd(24, { detail, body: 'classic' })
      const lay = new Crowd(24, { detail, body: 'lay' })
      crowds.push(classic, lay)
      const row = params.get('row') ?? 'bodies'
      const one = params.get('type') as BodyType | null
      const list: [BodyType, PoseName][] = one
        ? [[one, (params.get('pose') ?? 'stand') as PoseName]]
        : row === 'poses'
          ? (['walk', 'chart', 'talk', 'phone', 'behind', 'desk', 'sit', 'sitRead', 'reach', 'armsUp'] as PoseName[]).map((p) => ['adult', p])
          : row === 'play'
            ? [
                ['child', 'play'],
                ['elderly', 'lie'],
                ['teen', 'sitRead'],
                ['adult', 'reach'],
              ]
            : [
                ['child', 'stand'],
                ['teen', 'stand'],
                ['adult', 'stand'],
                ['elderly', 'cane'],
                ['wheelchair', 'wheel'],
              ]
      const gap = row === 'play' ? 2.2 : 1.45
      const heading = view === 'side' ? Math.PI / 2 : view === 'back' ? Math.PI : 0
      list.forEach(([type, pose], i) => {
        const x = (i - (list.length - 1) / 2) * gap
        for (const [c, dx] of [
          [classic, -0.34],
          [lay, 0.34],
        ] as const) {
          const f = c.add(type)
          f.pos.set(x + dx * (pose === 'lie' || pose === 'play' ? 2.2 : 1), 0, 0)
          f.heading = pose === 'lie' ? heading + Math.PI / 2 : heading
          f.setPose(pose, 0)
        }
      })
      if (params.has('xray')) for (const c of crowds) c.setXray(1)
      const width = one ? 1.6 : list.length * gap + 0.4
      const midY = 0.88
      // parallel views, framed on the row
      frame = (w, h) => {
        const aspect = w / h
        const halfH = Math.max(one ? 0.92 : 1.05, width / 2 / aspect)
        flat.left = -halfH * aspect
        flat.right = halfH * aspect
        flat.top = halfH
        flat.bottom = -halfH
        flat.updateProjectionMatrix()
      }
      if (view === 'top') {
        camera.position.set(0, 30, 0.001)
        controls.target.set(0, 0, 0)
      } else if (view === 'three') {
        camera.position.set(4, 4.5, 9.5)
        controls.target.set(0, 0.7, 0)
      } else {
        camera.position.set(0, midY, 30)
        controls.target.set(0, midY, 0)
      }
    }
    for (const c of crowds) {
      scene.add(c.group)
      c.sync(true)
    }
    ;(window as unknown as { __lab: unknown }).__lab = { crowds, camera, controls, renderer, scene }
    const stopFit = fitToBox(canvas, renderer, camera, (w, h) => frame(w, h))
    const stop = loopWhileVisible(canvas, (dt) => {
      for (const c of crowds) {
        c.tick(dt)
        c.sync()
      }
      controls.update()
      renderer.render(scene, camera)
    })
    return () => {
      stop()
      stopFit()
      box.removeEventListener('wheel', pageZoom, { capture: true })
      controls.dispose()
      light.dispose()
      for (const c of crowds) c.dispose()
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
