import * as THREE from 'three'
import { lookSrc, type Look } from '../sections/renderStyles'

/** The three drawn looks of a figure (public/renders/styles/<key>.<sketch|outline|poche>.png, drawn from v1's render by
 *  a fixed filter, scripts/export_render_styles.py) for the Render window's style pass. Each is ink with its drawing in
 *  its alpha, so the three are packed into one texture, a channel each: red the sketch, green the outline, blue the
 *  poché (the render's silhouette). Packing changes nothing in the drawings: only their alphas are read. */

/** the drawn looks, in the packed texture's channels */
export const DRAWN: readonly Look[] = ['sketch', 'outline', 'poche']

const image = (src: string) =>
  new Promise<HTMLImageElement>((ok, fail) => {
    const im = new Image()
    im.decoding = 'async'
    im.onload = () => ok(im)
    im.onerror = () => fail(new Error(`could not load ${src}`))
    im.src = src
  })

/** each drawn look's channel in the packed texture */
const CHANNEL = ['#ff0000', '#00ff00', '#0000ff']

/** The packed texture of render `key`'s three drawn looks. Packed by compositing alone, which the browser does on the
 *  GPU: each look's alpha is filled with its channel's colour and the three are added over black. Reading the images
 *  back to pack them pixel by pixel (getImageData) made the page wait on the GPU, seconds at a time when it was busy;
 *  the texture is the same to the bit (an opaque canvas keeps each channel as it was added). */
export async function loadLooks(key: string): Promise<THREE.CanvasTexture> {
  const ims = await Promise.all(DRAWN.map((l) => image(lookSrc(key, l))))
  const w = ims[0].naturalWidth
  const h = ims[0].naturalHeight
  const packed = document.createElement('canvas')
  packed.width = w
  packed.height = h
  const c = packed.getContext('2d')!
  c.fillStyle = '#000'
  c.fillRect(0, 0, w, h)
  c.globalCompositeOperation = 'lighter'
  const layer = document.createElement('canvas')
  layer.width = w
  layer.height = h
  const l = layer.getContext('2d')!
  ims.forEach((im, i) => {
    l.globalCompositeOperation = 'source-over'
    l.clearRect(0, 0, w, h)
    l.drawImage(im, 0, 0, w, h)
    // the look's alpha, in its channel's colour
    l.globalCompositeOperation = 'source-in'
    l.fillStyle = CHANNEL[i]
    l.fillRect(0, 0, w, h)
    c.drawImage(layer, 0, 0)
  })
  c.globalCompositeOperation = 'source-over'
  const tex = new THREE.CanvasTexture(packed)
  // data, not colour
  tex.colorSpace = THREE.NoColorSpace
  tex.anisotropy = 8
  return tex
}
