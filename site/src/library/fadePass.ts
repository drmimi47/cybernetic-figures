import * as THREE from 'three'

/** A scene drawn at an opacity, for the film's dissolves (library/scene.ts, sections/Lineup.tsx): lit, opaque bodies
 *  cannot simply be made see-through (their own limbs would show through them), so the scene is drawn whole into a
 *  render target and that picture laid over the canvas at the opacity asked, tone-mapped and in the output's colour
 *  space as the canvas's own drawing is. Its target follows the canvas's drawing-buffer size; at opacity 1 a caller
 *  draws the scene as it always does, straight to the canvas. */
export class FadePass {
  private readonly renderer: THREE.WebGLRenderer
  private rt: THREE.WebGLRenderTarget | null = null
  private readonly quad: THREE.Mesh
  private readonly material: THREE.ShaderMaterial
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly size = new THREE.Vector2()

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer
    this.material = new THREE.ShaderMaterial({
      uniforms: { tMap: { value: null }, uOpacity: { value: 1 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tMap;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          // the target holds the scene in linear light, premultiplied (opaque bodies over a clear ground): taken back
          // to straight colour, tone-mapped and put in the output's colour space as the canvas's own drawing is, then
          // premultiplied again at the opacity asked
          vec4 c = texture2D(tMap, vUv);
          float a = c.a;
          gl_FragColor = vec4(a > 1e-4 ? c.rgb / a : vec3(0.0), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          float o = a * uOpacity;
          gl_FragColor = vec4(gl_FragColor.rgb * o, o);
        }`,
      transparent: true,
      premultipliedAlpha: true,
      depthTest: false,
      depthWrite: false,
    })
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
  }

  /** Draw `scene` through `camera` over what the canvas already holds, at `opacity` (0..1). The renderer's scissor, if
   *  set, holds for the laying over (the target itself is drawn whole). */
  render(scene: THREE.Scene, camera: THREE.Camera, opacity: number): void {
    if (opacity <= 0.001) return
    const r = this.renderer
    r.getDrawingBufferSize(this.size)
    const w = Math.max(1, Math.round(this.size.x))
    const h = Math.max(1, Math.round(this.size.y))
    if (!this.rt || this.rt.width !== w || this.rt.height !== h) {
      this.rt?.dispose()
      this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 })
    }
    const scissor = r.getScissorTest()
    const clear = new THREE.Color()
    r.getClearColor(clear)
    const clearA = r.getClearAlpha()
    const auto = r.autoClear
    r.setRenderTarget(this.rt)
    r.setScissorTest(false)
    r.setClearColor(0x000000, 0)
    r.clear(true, true, false)
    r.autoClear = false
    r.render(scene, camera)
    r.setRenderTarget(null)
    r.setScissorTest(scissor)
    r.setClearColor(clear, clearA)
    this.material.uniforms.tMap.value = this.rt.texture
    this.material.uniforms.uOpacity.value = opacity
    r.render(this.scene, this.camera)
    r.autoClear = auto
  }

  dispose(): void {
    this.rt?.dispose()
    this.material.dispose()
    this.quad.geometry.dispose()
  }
}
