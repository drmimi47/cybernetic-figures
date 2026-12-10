// Written by scripts/export_opening_posters.mjs: each poster of the opening's first frame, and the stretch of the
// clinic's plan it holds (m; x0..x1 west to east, y0..y1 south to north). Opening.tsx lays it under the canvas where
// the stage draws that stretch (stage.ts panelFloor).

export interface OpeningPoster {
  src: string
  x0: number
  x1: number
  y0: number
  y1: number
}

export const OPENING_POSTERS: Record<'load-wide' | 'load-square' | 'load-tall' | 'still', OpeningPoster> = {
  'load-wide': { src: '/posters/opening/load-wide.webp', x0: -44.952, x1: -6.946, y0: 21.701, y1: 37.695 },
  'load-square': { src: '/posters/opening/load-square.webp', x0: -34.247, x1: -17.65, y0: 21.702, y1: 39.997 },
  'load-tall': { src: '/posters/opening/load-tall.webp', x0: -30.645, x1: -21.257, y0: 19.203, y1: 42.096 },
  'still': { src: '/posters/opening/still.webp', x0: -54.366, x1: 2.466, y0: -2.436, y1: 58.563 },
}
