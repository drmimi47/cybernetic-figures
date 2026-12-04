import type { Polygon } from '../data'
import { wallInfill } from '../story/poche'

/** Fills the flat's wall cavities (story/poche.ts `wallInfill`) off the page's frames and posts the rectangles back. The
 *  Swiss flat's walls are not all square, so its grid is fine and the fill takes a second or more: on the page, that
 *  stalled whatever was on screen as the Plugins section came near. */
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<{ walls: Polygon[]; rooms: Polygon[] }>) => void) | null
  postMessage(message: unknown): void
}

scope.onmessage = (e) => {
  scope.postMessage(wallInfill(e.data.walls, e.data.rooms))
}
