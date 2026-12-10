/** The tags over the Perceive window's sightline markers (sections/PerceiveWindow.tsx): where each goes, so none
 *  covers another or a marker. Pure, and cheap enough to run every frame (a handful of boxes). */

/** px: a tag's box as it is set (perceive.css: mono at 0.6rem, tracked, padded), estimated from its characters so no
 *  layout is read in the loop; and how far from its marker it sits */
export const TAG_CHAR = 6.6
export const TAG_PAD = 13
const TAG_H = 17
const TAG_GAP = 8
/** px: from a marker to a tag beside it, clear of the number over a figure's head */
const TAG_SIDE = 14

export type Box = { x: number; y: number; w: number; h: number }
const hit = (a: Box, b: Box) => a.x < b.x + b.w + 2 && b.x < a.x + a.w + 2 && a.y < b.y + b.h + 2 && b.y < a.y + a.h + 2

/** px: the box a number over a head takes, about the point it stands on (perceive.css .perceive__pin) */
export const pinBox = (x: number, y: number, out: Box): Box => Object.assign(out, { x: x - 12, y: y - 34, w: 24, h: 36 })

/** Where each tag goes, by its marker (px): beside it to the right, or, where that would cover a tag placed before it,
 *  a marker or something to `avoid` (the numbers over the heads), or leave the part of the picture it must stay `within` (or lie over
 *  what it must `keepOff`), the first of
 *  up-right, down-right, beside it to the left, up-left, down-left and a row further up or down that does not (else
 *  where it would cover least, pushed back inside). */
export function placeTags(
  ends: readonly { x: number; y: number }[],
  widths: readonly number[],
  out: Box[],
  avoid: readonly Box[] = [],
  /** the part of the picture a tag must stay in (px): beside the feed, inside the window */
  within: Box = { x: -Infinity, y: -Infinity, w: Infinity, h: Infinity },
  /** what a tag must not lie over, as it must not leave `within` (the feed's messages) */
  keepOff: readonly Box[] = [],
): void {
  const outside = (b: Box) =>
    b.x < within.x || b.y < within.y || b.x + b.w > within.x + within.w || b.y + b.h > within.y + within.h || keepOff.some((o) => o.h > 0 && hit(b, o))
  const dots: Box[] = ends.map((e) => ({ x: e.x - 6, y: e.y - 6, w: 12, h: 12 }))
  for (let i = 0; i < widths.length; i++) {
    const { x, y } = ends[i]
    const w = widths[i]
    const right = x + TAG_SIDE
    const left = x - TAG_SIDE - w
    const mid = y - TAG_H / 2
    const up = y - TAG_GAP - TAG_H
    const down = y + TAG_GAP
    const tries: Box[] = [
      [right, mid],
      [right, up],
      [right, down],
      [left, mid],
      [left, up],
      [left, down],
      [right, up - TAG_H - 4],
      [right, down + TAG_H + 4],
      [left, up - TAG_H - 4],
      [left, down + TAG_H + 4],
      [left, up - 2 * (TAG_H + 4)],
      [right, up - 2 * (TAG_H + 4)],
      [x - w / 2, down + 4],
    ].map(([bx, by]) => ({ x: bx, y: by, w, h: TAG_H }))
    const cost = (b: Box) =>
      (outside(b) ? 8 : 0) +
      out.slice(0, i).filter((o) => hit(b, o)).length * 3 +
      avoid.filter((o) => hit(b, o)).length * 2 +
      dots.filter((d, j) => j !== i && hit(b, d)).length
    let best = tries[0]
    let least = Infinity
    for (const b of tries) {
      const c = cost(b)
      if (c < least) {
        least = c
        best = b
      }
      if (c === 0) break
    }
    // kept inside, whatever it covers
    best.x = Math.max(within.x, Math.min(best.x, within.x + within.w - best.w))
    best.y = Math.max(within.y, Math.min(best.y, within.y + within.h - best.h))
    out[i] = best
  }
}
