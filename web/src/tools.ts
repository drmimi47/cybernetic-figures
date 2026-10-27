/** What a press on the plan does (ADR 0078, once the tool rail's tools, ADR 0048; the tool dock, ADR 0099).
 *  Select (default): a click picks a seed, a drag boxes several (ADR 0082), Shift / Ctrl / Cmd adding to the
 *  selection (Multi-select is removed, ADR 0100). A drag on a seed or on the selection's gumball moves the
 *  seeds selected (ADR 0064, 0083). Measure: a dimension between two points (ADR 0075). Copy pose (the tool
 *  dock's paint roller, ADR 0097): a click on a mannequin gives it the selected one's pose, a click on empty
 *  floor stops.
 *  Space held or the middle button pans whatever the tool, as does a two-finger scroll. */
export type Tool = 'select' | 'measure' | 'paint'
