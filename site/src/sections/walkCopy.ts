/** The walk-through section's words (sections/WalkThrough.tsx), in one place so tests/walk.test.ts can hold them to
 *  what the page may say. It is a feature of the plugins, not a seventh (the Plugins row stays at six). Its small labels
 *  naming the plugins it draws on (Pose · the drag, Animate · the walk, Perceive · what it sees) and the three numbered
 *  lines under its window (Every step on the floor. / Through its eyes. / Every stop leaves a trace.) were taken out on
 *  2026-12-07, the author's ask: unnecessary text on the page, the lead says it already. The figure goes where the designer sends it; nothing
 *  here says why it goes, what it is doing or how fast (ADR 0015). Its remarks are v1's, fixed templates each stating
 *  its number (public/data/walk.json, scripts/export_walk.py). */

export const WALK_COPY = {
  /** the author's head since 2026-12-09, saved with the text editor (until then "Send it somewhere." with "It walks
   *  there, and tells you what it saw." soft, over "Drag any figure across the plan. Its steps are laid out on the
   *  floor, it walks them where its body fits, and at every stop it reports what it sees, from its own eye height.").
   *  The band after the window ("A day in the space, not a single moment." / "Staff arrive, the clinic fills, the
   *  evening empties it: the same figures, posed for each hour.", 2026-12-08) was taken out the same day. */
  title: 'Rapidly simulate inhabitants.',
  lead: 'Identify oversights. Test sightlines. Feel the space.',
  /** the view from the eyes, opened over the drawing */
  eye: 'Through its eyes',
  /** what a screen reader hears for the window (the remarks are read from the tags themselves) */
  label:
    'A plan of a waiting room drawn in three dimensions. An older person is moved to a stop by the front desk with a move and rotate handle, footprints are laid out on the floor and it walks them; at the stop the view from its eyes opens over the drawing and is looked round, left, right, up and down. It is sent on to two more stops, and leaves a faint figure at each.',
}
