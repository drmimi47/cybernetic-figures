import { BODIES, seatedEye, type BodyType } from '../three/body'

/** The five bodies the reel's lineup shows (`Lineup.tsx`, library/reel.ts) and what each caption says. Pure.
 *
 *  (Until 2026-12-07 this also held the lineup's cycle and its pointer and key rules, when Every body was a section of
 *  its own the reader worked: which body it moved on to every 2.6 s, a pick, a drag told from a tap and a scroll, the
 *  arrow keys. The reel now picks the body by its time: `bodiesAt` in library/reel.ts.) */

/** the bodies along the row, left to right */
export const ORDER: BodyType[] = ['child', 'teen', 'adult', 'elderly', 'wheelchair']

/** m: eye height in the pose shown: standing, or seated in the chair */
export const eyeOf = (t: BodyType): number => (t === 'wheelchair' ? seatedEye(BODIES[t], 0.5) : BODIES[t].eye)

/** A caption is the body's name, then these words and its eye height: the key to the dashed line drawn across the
 *  figures at the eye height of the one shown. (Until 2026-12-04 a second line gave each stature, the chair's clear
 *  width for the wheelchair user, and a short dash stood for the words.) */
export const EYE_KEY = 'Eye level'

/** a caption's eye height, as the line is drawn at it */
export const eyeText = (t: BodyType): string => `${eyeOf(t).toFixed(2)} m`

/** What a screen reader hears for a body: its caption, the name and the eye level. */
export const spokenOf = (t: BodyType): string => `${BODIES[t].label}, ${EYE_KEY.toLowerCase()} ${eyeText(t)}`
