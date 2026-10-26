/** A step of the pipeline (ADR 0076), in order: Parse reads the plan, Syntax computes the heatmap layers on
 *  it, Populate places and poses the participants. */
export type Stage = 'parse' | 'syntax' | 'populate'
export const PIPELINE: Stage[] = ['parse', 'syntax', 'populate']
export const STAGE_LABEL: Record<Stage, string> = { parse: 'Parse', syntax: 'Syntax', populate: 'Populate' }
/** What each step does, for the Add step button's tooltip. */
export const STAGE_HINT: Record<Stage, string> = {
  parse: 'read the plan',
  syntax: 'the heatmap layers on the plan',
  populate: 'place and pose participants',
}
