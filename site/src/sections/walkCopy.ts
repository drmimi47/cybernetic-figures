/** The walk-through section's words (sections/WalkThrough.tsx), in one place so tests/walk.test.ts can hold them to
 *  what the page may say. It is a feature of the plugins, not a seventh (the Plugins row stays at six): its small labels
 *  name the plugins it draws on, each with what it gives here. The figure goes where the designer sends it; nothing
 *  here says why it goes, what it is doing or how fast (ADR 0015). Its remarks are v1's, fixed templates each stating
 *  its number (public/data/walk.json, scripts/export_walk.py). */

export const WALK_COPY = {
  title: 'Send it somewhere.',
  soft: 'It walks there, and tells you what it saw.',
  lead: 'Drag any figure across the plan. Its steps are laid out on the floor, it walks them where its body fits, and at every stop it reports what it sees, from its own eye height.',
  /** the plugins it draws on, quiet, in the order the loop uses them */
  uses: [
    { plugin: 'Pose', what: 'the drag' },
    { plugin: 'Animate', what: 'the walk' },
    { plugin: 'Perceive', what: 'what it sees' },
  ],
  /** under the window, one line for each part of the loop */
  lines: ['Every step on the floor.', 'Through its eyes.', 'Every stop leaves a trace.'],
  /** the view from the eyes, opened over the drawing */
  eye: 'Through its eyes',
  /** what a screen reader hears for the window (the remarks are read from the tags themselves) */
  label:
    'A plan of a waiting room drawn in three dimensions. An older person is moved to a stop by the front desk with a move and rotate handle, footprints are laid out on the floor and it walks them; at the stop the view from its eyes opens over the drawing and is looked round, left, right, up and down. It is sent on to two more stops, and leaves a faint figure at each.',
}
