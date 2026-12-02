import './looks.css'
import { Engine } from './engine'
import { Keys } from './keys'
import { kit, LOOKS, type LookId } from './looks'
import { Stage, type Settings } from './stage'

/** The mannequin studies page: one figure in five drawings, each study in detail, MotionBricks' keyframes, and a
 *  recommendation. Every figure is drawn live from the site's rig and poses. */

const settings: Settings = { pose: 'stand', bodies: 'one', view: 'close', sight: false, night: false }

const CONTROLS: { key: keyof Settings; label: string; options: [string, string][] }[] = [
  {
    key: 'pose',
    label: 'Pose',
    options: [
      ['stand', 'Stand'],
      ['walk', 'Walk'],
      ['talk', 'Talk'],
      ['phone', 'Phone'],
      ['sit', 'Sit'],
      ['reach', 'Reach'],
    ],
  },
  {
    key: 'bodies',
    label: 'Bodies',
    options: [
      ['one', 'One'],
      ['five', 'Five'],
    ],
  },
  {
    key: 'view',
    label: 'View',
    options: [
      ['close', 'Body'],
      ['detail', 'Detail'],
      ['plan', 'Plan'],
    ],
  },
  {
    key: 'sight',
    label: 'Sight',
    options: [
      ['false', 'Off'],
      ['true', 'On'],
    ],
  },
  {
    key: 'night',
    label: 'Ground',
    options: [
      ['false', 'Paper'],
      ['true', 'Night'],
    ],
  },
]

const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : `${Math.round(n)}`)
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

const PASSES: Record<LookId, string> = {
  today: 'Scene, tone map',
  porcelain: 'Scene, GTAO, tone map',
  shell: 'Scene, GTAO, tone map',
  ink: 'Scene with outline hulls, tone map',
  contour: 'Scene with outline hulls; lines in the shader',
}

const SOURCES: [string, string, string][] = [
  ['MotionBricks, project page (NVIDIA)', 'https://nvlabs.github.io/motionbricks/', 'nvlabs.github.io/motionbricks'],
  ['MotionBricks, the paper (SIGGRAPH 2026)', 'https://arxiv.org/pdf/2604.24833', 'arxiv.org/pdf/2604.24833'],
  ['MotionBricks, NVIDIA Research', 'https://research.nvidia.com/labs/dair/publication/motionbricks2026/', 'research.nvidia.com'],
  ['MotionBricks, X. B. Peng', 'https://xbpeng.github.io/projects/MotionBricks/index.html', 'xbpeng.github.io'],
  ['Unreal Engine, Mannequins asset pack', 'https://docs.unrealengine.com/marketplace/en-US/product/mannequins-asset-pack', 'docs.unrealengine.com'],
  [
    'Customise your mannequin’s appearance in UE5 (community tutorial)',
    'https://forums.unrealengine.com/t/community-tutorial-how-to-customize-your-mannequin-appearance-in-unreal-engine-5/653518',
    'forums.unrealengine.com',
  ],
]

export function mount(root: HTMLElement) {
  const today = kit('today', false).tris
  const porcelain = kit('porcelain', false).tris
  const shell = kit('shell', false).tris

  root.classList.add('lk')
  root.innerHTML = /* html */ `
    <header class="lk-top lk-wrap">
      <p class="lk-label"><span class="lk-dot" aria-hidden="true"></span>Cybernetic Figures</p>
      <p class="lk-label">Mannequin studies · v2</p>
    </header>

    <section class="lk-hero lk-wrap">
      <div>
        <p class="lk-label">Five studies, one rig</p>
        <h1 class="lk-h1">Five ways to draw <span class="lk-soft">a perceptant.</span></h1>
      </div>
      <p class="lk-lead">The site’s mannequins are lathed capsules in a matte clay. At plan scale they hold; up close they
        read low-poly, and they sit apart from a page of ink and paper. Every study here stands on the site’s own rig and
        poses, so <strong>only the drawing changes</strong>. Move the pointer and they look; drag a study to turn it.</p>
    </section>

    <nav class="lk-bar" aria-label="Settings for every figure on the page">
      <div class="lk-bar__in lk-wrap">
        ${CONTROLS.map(
          (c) => `
          <div class="lk-ctl" role="group" aria-label="${c.label}">
            <span class="lk-label">${c.label}</span>
            <div class="lk-seg">
              ${c.options.map(([v, l]) => `<button type="button" data-key="${c.key}" data-value="${v}" aria-pressed="${String(settings[c.key]) === v}">${l}</button>`).join('')}
            </div>
          </div>`,
        ).join('')}
      </div>
    </nav>

    <section class="lk-strip lk-wrap" aria-label="The same figure in each study">
      <div class="lk-strip__row">
        ${LOOKS.map(
          (l, i) => `
          <a class="lk-col" href="#look-${l.id}">
            <div class="lk-col__view"><canvas data-strip="${l.id}" aria-label="${l.name}: an adult mannequin"></canvas></div>
            <div class="lk-col__cap">
              <span class="lk-col__name"><span class="lk-col__num">0${i}</span>${l.name}</span>
              <span class="lk-label">${esc(l.after)}</span>
            </div>
          </a>`,
        ).join('')}
      </div>
    </section>

    <section class="lk-why lk-wrap" aria-labelledby="why-title">
      <p class="lk-label">Why it reads low-poly</p>
      <h2 class="lk-h2" id="why-title">The clay figure is built for the plan, <span class="lk-soft">then seen up close.</span></h2>
      <div class="lk-stats">
        <div class="lk-stat">
          <div class="lk-stat__num">28<small>sides</small></div>
          <p>Each limb is turned at 28 sides, the hands at 20, the feet at 22. At plan scale that is plenty; at the closing
            group’s size every side is a facet along the silhouette.</p>
        </div>
        <div class="lk-stat">
          <div class="lk-stat__num">0<small>occlusion</small></div>
          <p>A key, a fill and a rim, and no ambient occlusion: where an arm meets the chest nothing darkens, so the parts
            look set on one another rather than joined.</p>
        </div>
        <div class="lk-stat">
          <div class="lk-stat__num">${k(today.close)}<small>triangles</small></div>
          <p>Spread evenly over the body: the hand, the part a reader looks at after the face, is one squashed capsule, and
            the foot is another laid on its side.</p>
        </div>
      </div>
    </section>

    <section class="lk-cards lk-wrap" aria-label="The studies">
      ${LOOKS.map((l, i) => {
        const t = kit(l.id, false)
        const hull = t.outline > 0 ? ' + the same again as outline' : ''
        return `
        <article class="lk-card" id="look-${l.id}" aria-labelledby="name-${l.id}">
          <div class="lk-card__view">
            <canvas data-card="${l.id}" aria-label="${l.name} study, drag to turn"></canvas>
            <span class="lk-card__tag lk-label">${i === 0 ? 'Baseline' : `Study 0${i}`}</span>
            ${l.id === 'porcelain' ? '<span class="lk-card__tag lk-card__tag--rec lk-label">Recommended</span>' : ''}
          </div>
          <div class="lk-card__text">
            <div class="lk-card__head"><span class="lk-card__num">0${i}</span><h2 class="lk-card__name" id="name-${l.id}">${l.name}</h2></div>
            <p class="lk-label">${esc(l.after)}</p>
            <p class="lk-card__line">${esc(l.line)}</p>
            <dl class="lk-dl">
              ${l.changes.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}
              <div><dt>Triangles</dt><dd class="num">${k(t.tris.close)} up close · ${k(t.tris.crowd)} at crowd detail, as the Plan view draws it${hull}</dd></div>
              <div><dt>Passes</dt><dd>${PASSES[l.id]}</dd></div>
            </dl>
            <p class="lk-card__fits"><b>Fits</b> ${esc(l.fits)}</p>
          </div>
        </article>`
      }).join('')}
    </section>

    <section class="lk-keys lk-wrap" aria-labelledby="keys-title">
      <div class="lk-keys__grid">
        <div>
          <p class="lk-label">After MotionBricks</p>
          <h2 class="lk-h2" id="keys-title">Keyframes ahead, <span class="lk-soft">primitives in the accent.</span></h2>
        </div>
        <p class="lk-lead">In its videos, MotionBricks draws the poses a character is heading for as pale ghost bodies and
          its smart primitives, the things a character can use, as thin wireframes. The site’s Pose feature already places
          figures by the plan and poses them by the brief; drawn this way, a reader sees where a figure is going and what it
          will do there before it does. The poses are the site’s own; this timing is scripted, not generated.</p>
      </div>
      <div class="lk-keys__view"><canvas data-keys aria-label="A porcelain figure walks to a bench and sits, its keyframes drawn ahead of it"></canvas></div>
      <div class="lk-legend lk-label">
        <span><i class="ghost"></i>Keyframe</span>
        <span><i class="ring"></i>Its footprint and facing</span>
        <span><i class="path"></i>Path</span>
        <span><i class="prim"></i>Smart primitive: the bench</span>
      </div>
    </section>

    <section class="lk-rec lk-wrap" aria-labelledby="rec-title">
      <p class="lk-label">Recommendation</p>
      <h2 class="lk-h2" id="rec-title">Porcelain for the body, <span class="lk-soft">Ink for the plan.</span></h2>
      <div class="lk-rec__grid">
        <p class="lk-quote">One body, drawn two ways: <em>sculpted</em> where a reader meets a figure, <em>drawn</em> where the
          plan is the subject.</p>
        <ol class="lk-list">
          <li><span><b>Porcelain as the site’s one figure.</b> It removes the low-poly read where it shows, keeps the warm white
            and the visor, and its parts hang from the same joints, so the rig, the crowd and every pose stay as they are.
            At crowd detail it is ${k(porcelain.crowd)} triangles a figure against today’s ${k(today.crowd)}.</span></li>
          <li><span><b>Ink in plan views and anything exported.</b> The story’s plan is linework and poché; an outlined figure
            belongs to it. Same geometry, a second set of materials.</span></li>
          <li><span><b>Keyframes in the Pose chapter.</b> MotionBricks’ ghosts are the clearest way to show automatic posing:
            where a figure is going, and what it will do there.</span></li>
          <li><span><b>Shell for the Pose plugin only.</b> It is the most legible rig (${k(shell.close)} triangles up close),
            but it borrows Unreal’s signature, and its joints turn busy at plan scale.</span></li>
          <li><span><b>Contour as one moment.</b> When the story turns to what a figure sees, its body can turn to level lines
            with its eye line in the accent.</span></li>
        </ol>
      </div>
      <div class="lk-steps">
        <div class="lk-step"><span class="lk-label">01 · Geometry</span><h3>Swap the parts, keep the rig</h3>
          <p><code>three/shapes.ts</code> builds from <code>looks/sculpt.ts</code>: the same part names, joints and scales, so
            <code>Rig</code>, <code>Crowd</code> and every pose are untouched. Two details: close-ups at 1.0, the story’s crowd at 0.42.</p></div>
        <div class="lk-step"><span class="lk-label">02 · Light</span><h3>Environment first, occlusion up close</h3>
          <p><code>three/studio.ts</code> turns environment-led, and the close-up canvases (the lineup, the closing group, the
            manifesto) render through a composer with GTAO. The story’s crowd keeps one pass until it is measured.</p></div>
        <div class="lk-step"><span class="lk-label">03 · Materials</span><h3>Two sets, one accent</h3>
          <p><code>three/materials.ts</code> gains the porcelain set and the ink set. The plan views and the export take ink;
            the visor and its glow stay as they are.</p></div>
      </div>
    </section>

    <section class="lk-src lk-wrap" aria-labelledby="src-title">
      <p class="lk-label" id="src-title">Sources</p>
      <ul>
        ${SOURCES.map(([t, url, short]) => `<li><span><a href="${url}" target="_blank" rel="noopener">${esc(t)} ↗</a></span><span>${short}</span></li>`).join('')}
      </ul>
      <p class="lk-foot">Every figure on this page is drawn live from the site’s rig and poses (<code>site/src/three</code>) and
        these studies’ code (<code>site/src/looks</code>). The triangle counts are counted from the geometry as it is built here.</p>
    </section>
  `

  const engine = new Engine()
  // the strip shows one adult, whole or waist up
  const stripOf = (s: Settings): Settings => ({ ...s, bodies: 'one', view: s.view === 'detail' ? 'detail' : 'close' })
  const strip = LOOKS.map((l) => new Stage(engine, root.querySelector<HTMLCanvasElement>(`[data-strip="${l.id}"]`)!, l.id, stripOf(settings), { follow: true }))
  const cards = LOOKS.map((l) => new Stage(engine, root.querySelector<HTMLCanvasElement>(`[data-card="${l.id}"]`)!, l.id, settings, { drag: true }))
  const keys = new Keys(engine, root.querySelector<HTMLCanvasElement>('[data-keys]')!, settings.night)

  root.querySelectorAll<HTMLButtonElement>('.lk-seg button').forEach((b) =>
    b.addEventListener('click', () => {
      const key = b.dataset.key as keyof Settings
      const raw = b.dataset.value!
      const value = raw === 'true' ? true : raw === 'false' ? false : raw
      ;(settings as unknown as Record<string, unknown>)[key] = value
      root.querySelectorAll<HTMLButtonElement>(`.lk-seg button[data-key="${key}"]`).forEach((o) => o.setAttribute('aria-pressed', String(o === b)))
      for (const s of strip) s.set(s.look, stripOf(settings))
      for (const c of cards) c.set(c.look, settings)
      keys.setNight(settings.night)
    }),
  )
  engine.start()
  if (import.meta.env.DEV) Object.assign(window, { __lk: { engine, strip, cards, keys, settings } })
}

const host = document.getElementById('looks')
if (host) mount(host)
