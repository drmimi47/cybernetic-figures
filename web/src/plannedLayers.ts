// spatial syntax still to come (ADR 0108, 0109): placeholders under Syntax's Layers, each a kind of reading
// other than a heatmap (a heatmap would join the Monochromatic heatmap's layers) that gives a mannequin what
// the heatmaps do not, a facing, a spot at a threshold or something to lean on. Populate's Weights chart
// gives each a vertex too (ADR 0111)
export const PLANNED: { name: string; text: string }[] = [
  {
    name: 'Focal points',
    text: "What each room's geometry points at: its windows' centres, the doorway opposite, the far end of its long axis. Each seed in the room is given a facing toward one of them.",
  },
  {
    name: 'Approach axes',
    text: 'The line straight out from each doorway and the entrance, where someone about to pass through stands facing the opening: a spot and a facing at each threshold, where Path Activity only brightens.',
  },
  {
    name: 'Refuge edges',
    text: "Stretches of wall worth leaning on, after prospect and refuge: long enough for a body, clear of doors, corners and narrow passages, and with a good view of the room's middle. Each is scored, so only the best are kept.",
  },
]
