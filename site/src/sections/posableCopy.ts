/** The Posable section's words (sections/Posable.tsx), in one place so tests/ragdoll.test.ts can hold them to what the
 *  page may say. True to v1: every figure Populate places is an editable 3D rig, posed by hand joint by joint (v1's
 *  gumball, ADR 0079, 0081), and each figure's render is its own (backend render/, cached per figure). The author's
 *  words since 2026-12-08: the difference from an image model that redraws the whole picture (until then "Yes, each
 *  figure is fully posable." and "Every figure placed in your drawing is a jointed body, not a flat cut-out. Pick one
 *  up and set it in any pose by hand, joint by joint. It stays editable, so it can be posed again whenever the design
 *  moves on."). */
export const POSABLE_COPY = {
  // the author's since 2026-12-09, saved with the text editor (until then "Change one figure. Nothing else moves.")
  title: 'Parametric to the bone.',
  // the author's since 2026-12-09: the body, then its last line after a line break (until then one paragraph, "...Pose
  // it, move it, dress it again, as many times as you like; ... No re-rendering the whole image.")
  body:
    'Every figure is its own jointed body. Pose it and move it as many times as you like; the rest of the drawing ' +
    'stays exactly as it was.',
  end: 'No re-rendering the whole image again.',
  /** the window, for a screen reader */
  label:
    'A porcelain mannequin in a small 3D room, waving. Tap it to see it react, or drag it with a pointer or a finger to ' +
    'pick it up and throw it.',
}
