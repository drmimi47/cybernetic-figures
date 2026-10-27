// Wheel and trackpad gestures, as in Figma / Miro (ADR 0041), read alike on the plan (Viewport) and in the
// mannequin viewer (navigation.ts, ADR 0085): a pinch (the browser sends it as Ctrl + wheel) zooms at the
// cursor; a trackpad's two-finger scroll pans; a mouse wheel zooms at the cursor. A gesture is told apart by
// its first event (pixel deltas, sideways or small: trackpad; whole notches: mouse) and keeps that reading
// until it pauses, so a fast flick does not switch to zooming halfway; a sideways delta later in a gesture
// read as a mouse's shows it was a trackpad's after all.

const WHEEL_RATE = 0.0015 // zoom per wheel pixel (a 100 px notch zooms ~16%)
const PINCH_RATE = 0.01 // zoom per pinch pixel
const PINCH_MAX = 30 // px: caps one Ctrl + wheel notch at ~35%
const NOTCH_MIN = 40 // px: a gesture's first delta below this (or sideways) reads as a trackpad
const GESTURE_GAP = 200 // ms between wheel events that start a new gesture
const LINE_PX = 16 // px per line when the browser reports wheel lines

/** One wheel event read as a zoom (the view's size is multiplied by `zoom`: > 1 zooms out; `notch`: a
 *  mouse wheel's whole notch, which a view may ease) or a pan by `pan` screen pixels. */
type WheelMove = { zoom: number; notch: boolean } | { pan: [number, number] }

/** A reader of one element's wheel events (it remembers the gesture in progress). */
export function wheelReader(): (e: WheelEvent) => WheelMove {
  const gesture = { pad: false, t: -Infinity }
  return (e) => {
    const px = e.deltaMode === 1 ? LINE_PX : 1 // Firefox may report lines
    const dx = e.deltaX * px,
      dy = e.deltaY * px
    if (e.ctrlKey) return { zoom: wheelZoom(e), notch: Math.abs(dy) >= NOTCH_MIN }
    if (e.timeStamp - gesture.t > GESTURE_GAP) gesture.pad = e.deltaMode === 0 && (dx !== 0 || Math.abs(dy) < NOTCH_MIN)
    else if (dx !== 0 && e.deltaMode === 0) gesture.pad = true
    gesture.t = e.timeStamp
    return gesture.pad ? { pan: [dx, dy] } : { zoom: wheelZoom(e), notch: true }
  }
}

/** One wheel event read as a zoom: a pinch (Ctrl + wheel), or a mouse wheel's notch; > 1 zooms out. */
function wheelZoom(e: WheelEvent): number {
  const dy = e.deltaY * (e.deltaMode === 1 ? LINE_PX : 1)
  return e.ctrlKey ? Math.exp(Math.max(-PINCH_MAX, Math.min(PINCH_MAX, dy)) * PINCH_RATE) : Math.exp(dy * WHEEL_RATE)
}
