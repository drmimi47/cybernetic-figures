import { PALETTE, type Ink } from '../palette'

/** v1's kinds of space and how the story colours them (stage.ts): each kind in one of the six inks, the ink itself for
 *  its node in the access graph and a floor of the same hue. v1 reads a kind from a room's name; most of a clinic's
 *  rooms (exam rooms among them) it calls `other`. Pure. */

export const KIND_INK: Record<string, Ink> = {
  entrance: 'marigold',
  waiting: 'marigold',
  living: 'marigold',
  corridor: 'cobalt',
  office: 'violet',
  bath: 'jade',
  storage: 'rose',
  kitchen: 'signal',
  bedroom: 'signal',
}

/** The floors' greys, as the page's grey layer shows them (base.css body::after, `grayscale(1)`: Rec. 709 luma of
 *  the sRGB colour): each ink its own step, a step apart from the next, darkest for the darkest ink, so the kinds stay
 *  apart in grey and every node's dot (its full ink) is darker than its own floor; the `other` rooms lightest, nearly
 *  the paper (decided 2026-12-03: until then each kind's floor was its ink's pale tint, all of them 0.91-0.94 in grey,
 *  one grey under the layer). Signal's kinds (kitchen, bedroom) are not in the clinic. */
export const FLOOR_GREY: Record<Ink, number> = {
  cobalt: 0.58,
  violet: 0.66,
  signal: 0.7,
  jade: 0.74,
  rose: 0.81,
  marigold: 0.89,
}
export const OTHER_GREY = 0.955

/** 0..1 sRGB channels of a #rrggbb colour */
export function rgbOf(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

/** Rec. 709 luma of an sRGB colour: the grey the page's grey layer turns it into */
export function luma(hex: string): number {
  const [r, g, b] = rgbOf(hex)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** `hex` mixed toward white until its grey is `grey` (never darker than it is), as #rrggbb */
export function toGrey(hex: string, grey: number): string {
  const y = luma(hex)
  const t = y >= 1 ? 0 : Math.max(0, Math.min(1, (grey - y) / (1 - y)))
  return (
    '#' +
    rgbOf(hex)
      .map((c) => Math.round((c + (1 - c) * t) * 255))
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  )
}

/** A kind's node: its ink, or the third ink for `other` */
export const kindInk = (type: string): string => (KIND_INK[type] ? PALETTE[KIND_INK[type]] : PALETTE.ink3)

/** A kind's floor: its ink lightened to its step of grey; `other` the paper's own grey lightened to OTHER_GREY */
export function kindFloor(type: string): string {
  const ink = KIND_INK[type]
  return ink ? toGrey(PALETTE[ink], FLOOR_GREY[ink]) : toGrey(PALETTE.paper2, OTHER_GREY)
}
