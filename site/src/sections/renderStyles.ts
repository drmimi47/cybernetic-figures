/** The styles the Render section's after-image can be shown in (RenderPrompt.tsx), top to bottom on its slider: the
 *  person v1's Render stage made, then a sketch, an outline and a poché drawn from that render by a fixed filter
 *  (scripts/export_render_styles.py, public/renders/styles/), not by the image model. */

export type Look = 'render' | 'sketch' | 'outline' | 'poche'

export const LOOKS: readonly { id: Look; name: string; drawn: string }[] = [
  { id: 'render', name: 'Render', drawn: '' },
  { id: 'sketch', name: 'Sketch', drawn: 'drawn as a pencil sketch' },
  { id: 'outline', name: 'Outline', drawn: 'drawn as an outline' },
  { id: 'poche', name: 'Poché', drawn: 'drawn as a solid poché' },
]

/** Where a figure's image in a style is. */
export const lookSrc = (key: string, look: Look) =>
  look === 'render' ? `/renders/${key}.png` : `/renders/styles/${key}.${look}.png`

/** The stop a key moves the slider to from stop `at` of `n`, stops counted from the top (the row's left on a phone):
 *  Up and Left one up, Down and Right one down, Home the first and End the last, held at the ends. Null for a key the
 *  slider does not take. */
export function stepLook(at: number, key: string, n: number = LOOKS.length): number | null {
  switch (key) {
    case 'ArrowUp':
    case 'ArrowLeft':
      return Math.max(0, at - 1)
    case 'ArrowDown':
    case 'ArrowRight':
      return Math.min(n - 1, at + 1)
    case 'Home':
      return 0
    case 'End':
      return n - 1
    default:
      return null
  }
}

/** The stop nearest a point (a pointer on the slider), given each stop's centre: dragging snaps to stops. */
export function nearestStop(x: number, y: number, centres: readonly { x: number; y: number }[]): number {
  let best = 0
  let d = Infinity
  centres.forEach((c, i) => {
    const e = Math.hypot(c.x - x, c.y - y)
    if (e < d) {
      d = e
      best = i
    }
  })
  return best
}
