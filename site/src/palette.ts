/** The site's palette for three.js and canvas drawing: the same values as the colour tokens in styles/tokens.css
 *  (camelCase here, kebab-case there: `cobaltDeep` is `--cobalt-deep`). Change a colour in both places.
 *
 *  Warm paper and near-black ink, and six inks. Each ink comes as a strong colour (fills, marks, lines), a deep shade
 *  that holds 4.5:1 as text on the paper, a soft and a pale tint for blocks of colour, and a light one that holds
 *  4.5:1 on the night. No single ink stands for the product: each stage of it owns one (ROLE). */
export const PALETTE = {
  paper: '#f3f1ec',
  paper2: '#ebe8e1',
  paper3: '#e1ddd3',
  card: '#faf9f6',
  ink: '#141416',
  ink2: '#6b6862',
  ink3: '#9a968e',
  night: '#0e0f12',
  night2: '#17181c',
  nightInk: '#f2f0ea',
  nightInk2: '#8d8b86',

  cobalt: '#254df3',
  cobaltDeep: '#1c3dbb',
  cobaltSoft: '#c5d7ff',
  cobaltTint: '#e4edff',
  cobaltLight: '#8aaeff',

  signal: '#fc4e2c',
  signalDeep: '#bd3216',
  signalSoft: '#ffc7ba',
  signalTint: '#ffe8e2',
  signalLight: '#ff8066',

  marigold: '#ffb629',
  marigoldDeep: '#9c5a00',
  marigoldSoft: '#ffd995',
  marigoldTint: '#ffefd4',
  marigoldLight: '#ffbf4c',

  jade: '#0bad87',
  jadeDeep: '#0f745b',
  jadeSoft: '#adead4',
  jadeTint: '#ddf7ed',
  jadeLight: '#61d7b2',

  violet: '#8c4ade',
  violetDeep: '#7632c2',
  violetSoft: '#dbcafc',
  violetTint: '#f0eafe',
  violetLight: '#c1a0fb',

  rose: '#fb77a1',
  roseDeep: '#b52961',
  roseSoft: '#ffc8d6',
  roseTint: '#feeaef',
  roseLight: '#f99fb8',
} as const

export type Ink = 'cobalt' | 'signal' | 'marigold' | 'jade' | 'violet' | 'rose'

/** What each ink stands for, on the page and in the 3D. The keypoint palette (three/keypoints.ts KP_COLOR) is data,
 *  apart from these. */
export const ROLE = {
  /** the primary action (buttons, links, focus), and the drawing itself: Read, Revise, Where it stands */
  action: 'cobalt',
  drawing: 'cobalt',
  /** what a figure sees: fields of view, the routes seen, a lit visor, the eye line (the old accent) */
  sight: 'signal',
  /** the people: Populate, the brief, the figures placed (the field itself is data and stays graphite) */
  people: 'marigold',
  /** bodies and poses: Pose, Every body */
  body: 'rose',
  /** time: Animate, the day */
  time: 'jade',
  /** the picture made: Render, the manifesto */
  picture: 'violet',
} as const satisfies Record<string, Ink>
