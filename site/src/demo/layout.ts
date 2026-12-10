/** The demo window's measures worked out in code (demo/DemoApp.tsx; the rest are sections/demo.css's --ws-* tokens). */

/** lines the brief's box grows to before it scrolls (its scrollbar hidden, demo.css .ws-pill__box) */
export const PILL_LINES = 3

/** The brief's box as tall as its words, from one line to `lines`, its scroll only past them: the height its content
 *  asks (`scrollHeight`, padding in, the box border-box) held to `lines` lines and the padding. */
export function boxHeight(scrollHeight: number, lineHeight: number, padY: number, lines = PILL_LINES): { h: number; scrolls: boolean } {
  const most = lines * lineHeight + padY
  const least = lineHeight + padY
  return { h: Math.max(least, Math.min(scrollHeight, most)), scrolls: scrollHeight > most + 0.5 }
}

/** The height the open panel is given: its content's (`natural`), held to the room the stage leaves it (`room`). */
export const panelHeight = (natural: number, room: number) => Math.max(0, Math.min(Math.ceil(natural), Math.floor(room)))

/** px: the panel's least gap over the pill */
export const PANEL_PILL_GAP = 12

/** The room the panel keeps at its top and at its foot, the same at both so its middle stays the stage's: the window's
 *  inset, or, where the pill reaches under the panel (`pill.left` short of its right edge and a gap), clear of the pill
 *  as tall as the brief has made it. */
export function panelRoom(stageH: number, panelRight: number, pill: { left: number; top: number } | null, inset: number, gap = PANEL_PILL_GAP): number {
  if (!pill || pill.left >= panelRight + gap) return inset
  return Math.max(inset, stageH - pill.top + gap)
}
