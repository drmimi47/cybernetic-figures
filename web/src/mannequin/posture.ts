import type { Posture } from '../vendor/mannequin/index.js'

// A mannequin's posture (ADR 0055), kept per seed: mannequin.js's own posture record. This module has no
// three.js, so the plan can key its figures without loading it.

export type { Posture }

/** A posture's key: the same for the same posture (null: the default one). */
export const postureKey = (p: Posture | null) => (p ? JSON.stringify(p.data) : 'default')
