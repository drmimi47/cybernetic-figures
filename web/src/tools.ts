/** What a press on the plan does (ADR 0078, once the tool rail's tools, ADR 0048). Select (default): a click
 *  picks a seed, a drag boxes several (ADR 0082). Multi-select: a click adds or removes a seed, a drag boxes
 *  several more. With either, a drag on a seed or on the selection's gumball moves the seeds selected (ADR
 *  0064, 0083). Measure: a dimension between two points (ADR 0075). Space held or the middle button pans
 *  whatever the tool, as does a two-finger scroll. */
export type Tool = 'select' | 'multi' | 'measure'
