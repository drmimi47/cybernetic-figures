/** The grid a plan's layers, fits and Populate are computed on (ADR 0017, 0130): 1" cells, as every Swiss plan
 *  has them (the largest, 164 m², is ~250k floor cells), or for a plan too large for that (the demo's 2,700 m²
 *  hospital ward: 4.2M cells at 1", minutes to compute) the finest of 2" and 4" that keeps its floor under
 *  MAX_FLOOR_CELLS. Inches, so a coarser plan's cells still nest the 1" ones. */

/** m: the grids tried, finest first (1", 2", 4"). */
export const GRID_STEPS = [0.0254, 0.0508, 0.1016] as const
/** Floor cells a plan's grid may have at most, unless even the coarsest step has more. */
export const MAX_FLOOR_CELLS = 600_000

/** The grid (m) for a plan of `area` m² of floor (unknown: 1"). */
export function gridRes(area: number | undefined): number {
  if (!area || !Number.isFinite(area)) return GRID_STEPS[0]
  return GRID_STEPS.find((r) => area / (r * r) <= MAX_FLOOR_CELLS) ?? GRID_STEPS[GRID_STEPS.length - 1]
}

/** A large plan (ADR 0130, 0143): one whose floor needs a grid coarser than the finest, as the hospital ward's
 *  does (every Swiss flat is on the finest). Its plan figures are drawn a little smaller. */
export const isLargePlan = (area: number | undefined) => gridRes(area) > GRID_STEPS[0]
/** A large plan's figure image side (px; planFigure.ts draws 1024 otherwise): its figures are a few pixels
 *  wide at its fit and a hundred are drawn one after another, so each is drawn a little smaller (about half
 *  the pixels). */
export const LARGE_FIGURE_PX = 768
