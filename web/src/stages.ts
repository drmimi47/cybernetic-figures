/** A step of the pipeline (ADR 0076), in order: Parse reads the plan, Syntax computes the heatmap layers on
 *  it, Populate places and poses the participants, Sense has each report what it sees (ADR 0087), shown as
 *  Umwelt: the world as each participant perceives it, fed back to the system (ADR 0109; the code keeps
 *  `sense`). */
export type Stage = 'parse' | 'syntax' | 'populate' | 'sense'
export const PIPELINE: Stage[] = ['parse', 'syntax', 'populate', 'sense']
export const STAGE_LABEL: Record<Stage, string> = {
  parse: 'Parse',
  syntax: 'Syntax',
  populate: 'Populate',
  sense: 'Umwelt',
}
/** What each step does, for the Add step button's tooltip. */
export const STAGE_HINT: Record<Stage, string> = {
  parse: 'read the plan',
  syntax: 'the heatmap layers on the plan',
  populate: 'place and pose participants',
  sense: 'each participant reports the space it sees from where it stands',
}
