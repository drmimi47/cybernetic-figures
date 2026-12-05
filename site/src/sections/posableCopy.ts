/** The Posable section's words (sections/Posable.tsx), in one place so tests/ragdoll.test.ts can hold them to what the
 *  page may say. True to v1: every figure Populate places is an editable 3D rig, posed by hand joint by joint (v1's
 *  gumball, ADR 0079, 0081). */
export const POSABLE_COPY = {
  title: 'Yes, each figure is fully posable.',
  body:
    'Every figure placed in your drawing is a jointed body, not a flat cut-out. Pick one up and set it in any pose by ' +
    'hand, joint by joint. It stays editable, so it can be posed again whenever the design moves on.',
  /** the small hint in the window, until the reader first clicks or takes hold of the figure */
  hint: 'Tap it. Grab it.',
  /** the window, for a screen reader */
  label:
    'A porcelain mannequin in a small 3D room, waving. Tap it to see it react, or drag it with a pointer or a finger to ' +
    'pick it up and throw it.',
}
