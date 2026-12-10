/** Ctrl + wheel over the demo window's stage zooms the plan (the author's ask, 2026-12-09), the one place the site takes
 *  that chord from the browser (tests/zoom.test.ts holds it to the stage). A trackpad pinch arrives as Ctrl + wheel in
 *  Chrome, Edge and Firefox, so it zooms the plan too. A plain wheel is the page's (it scrolls), Ctrl + wheel anywhere
 *  else stays the browser's page zoom, and so do the keys (Ctrl/Cmd with + / - / 0: src/zoom.ts). Cmd + wheel is not
 *  the browser's zoom on a Mac, so it is left alone too. Pure: DemoApp.tsx PlanArea listens on the stage and eases the
 *  plan's zoom toward where the wheel has asked. */

/** px a line and a page of wheel count as (WheelEvent.deltaMode 1 and 2) */
const LINE_PX = 16
const PAGE_PX = 400
/** the zoom's rate: e^(-RATE · px), so a mouse's notch (about 100 px) zooms by 1.25 and a pinch's small steps by a
 *  percent or two; one event counts at most CAP px */
export const WHEEL_RATE = 0.0022
const CAP = 200

/** The factor a wheel event zooms the plan by (above 1 in, toward the pointer), or null where it is not the plan's to
 *  take: anything but Ctrl + wheel. */
export function wheelZoomOf(e: { ctrlKey: boolean; deltaY: number; deltaMode: number }): number | null {
  if (!e.ctrlKey) return null
  const px = e.deltaY * (e.deltaMode === 1 ? LINE_PX : e.deltaMode === 2 ? PAGE_PX : 1)
  if (!Number.isFinite(px) || px === 0) return 1
  return Math.exp(-WHEEL_RATE * Math.max(-CAP, Math.min(CAP, px)))
}

/** The share of what is left to zoom that each frame takes while it eases there (about 0.1 s to settle) */
export const WHEEL_EASE = 0.35
