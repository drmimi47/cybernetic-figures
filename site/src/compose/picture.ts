/** The Compose window's picture and the camera matched to it, by hand (a proposal: nothing here was computed from the
 *  photo). The picture is the Temple of Apollo at Side, Turkey, at sunset (public/compose/side.jpg, 819 x 1024 px; its
 *  source and licence in site/README.md). Its camera is a pinhole, level with the ground, read off the picture:
 *  - the horizon is the sea line, row HORIZON (a level camera's horizon is its eye's row);
 *  - its height above the ground, EYE, is set so the column bases and shafts come out at their likely sizes: a plinth
 *    and its mouldings about 0.6 m high and a shaft about 0.85 m across, alike at the colonnade (row 668) and the
 *    broken column (row 815), whose bases stand twice as large in the picture, as the horizon says they should;
 *  - its focal length, FOCAL, a 35 mm lens's on the picture's long side; on the ground it changes only how quickly a
 *    figure walking away shrinks, not its size where it stands.
 *  The world: metres, y up, the camera's eye at (0, EYE, 0) looking along -z, x to the picture's right, as three.js
 *  draws it. Pure. */

export const PICTURE = {
  /** px: the picture's size */
  w: 819,
  h: 1024,
  src: '/compose/side.jpg',
} as const

/** px: the horizon's row, the sea line */
export const HORIZON = 518
/** px: the focal length, on the picture's pixels */
export const FOCAL = 1000
/** m: the eye's height above the ground */
export const EYE = 3.4
/** px: the column the camera looks along (the picture's middle) */
export const CX = PICTURE.w / 2

/** A point on the ground (m): across, and along -z away from the camera. */
export interface Ground {
  x: number
  z: number
}

/** Where a world point (m) falls in the picture (px), or null behind the camera. */
export function toPicture(x: number, y: number, z: number): [number, number] | null {
  const d = -z
  if (d <= 1e-6) return null
  return [CX + (FOCAL * x) / d, HORIZON + (FOCAL * (EYE - y)) / d]
}

/** The ground point under a picture point (px) below the horizon. */
export function groundAt(px: number, py: number): Ground {
  const d = (FOCAL * EYE) / Math.max(1e-6, py - HORIZON)
  return { x: ((px - CX) * d) / FOCAL, z: -d }
}

/** px a metre, at a picture row on the ground (as tall as a metre stands there) */
export const pxPerMetre = (py: number) => Math.max(0, py - HORIZON) / EYE

/** The ground point's picture row (px) */
export const rowOf = (g: Ground) => HORIZON + (FOCAL * EYE) / Math.max(1e-6, -g.z)
