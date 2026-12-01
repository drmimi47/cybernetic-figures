// The Render stage's client (ADR 0140): backend/src/kinematic_entourage/render/api.py. The browser never calls
// the image model and never keeps the key: it posts the key once to the local server and learns only whether one
// is set.

import type { UserTypeId } from '../userTypes'

/** The image model and whether a key is set, and from where (the panel, the environment or .env); never the key. */
export interface RenderStatus {
  provider: string
  model: string
  needs_key: boolean
  key_set: boolean
  key_from: 'panel' | 'env' | '.env' | null
}

/** One figure as the render cache knows it. */
export interface RenderSpec {
  type: UserTypeId
  aid: boolean
  height: number
  /** mannequin.js's posture record's data (posture.ts); null: the default posture. */
  pose: unknown[] | null
  style: string
  /** The figure's own appearance note, in the user's words (ADR 0143); empty: none. */
  note: string
}

/** A point of the posed mannequin in its own frame, as a share of its height: x its left, y up, z forward. */
export interface Pt {
  x: number
  y: number
  z: number
}
/** The posed mannequin measured, for the posture's description (render/prompt.py PoseSummary). */
export interface PoseSummary {
  pelvis: Pt
  l_hand: Pt
  r_hand: Pt
  l_foot: Pt
  r_foot: Pt
  l_elbow: number
  r_elbow: number
  l_knee: number
  r_knee: number
  /** Where the elbows and the head are (ADR 0143). */
  l_elbow_at: Pt
  r_elbow_at: Pt
  head: Pt
  head_turn: number
  head_pitch: number
  lean: number
  /** Where each part lands in the overhead reference, and whether it is seen from above (ADR 0144). */
  marks?: Marks
}
/** A part in the overhead reference: % of the width from the left, % of the height from the top, and whether
 *  the camera straight above sees it or it is hidden under the body. */
export interface Mark {
  u: number
  v: number
  seen: boolean
}
export type Marks = Record<
  'head' | 'l_hand' | 'r_hand' | 'l_elbow' | 'r_elbow' | 'l_knee' | 'r_knee' | 'l_foot' | 'r_foot',
  Mark
>

/** A render on disk: its image (a transparent PNG, the person seen from above facing up the image) and the
 *  square it fills, `half` m each side of the body centre. */
export interface Rendered {
  key: string
  url: string
  half: number
}

/** A failed call, with the backend's short kind (no_key, bad_key, quota, refused, network, timeout, ...). */
export class RenderFailure extends Error {
  readonly kind: string
  constructor(kind: string, message: string) {
    super(message)
    this.kind = kind
  }
}

async function call<T>(url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let r: Response
  try {
    r = await fetch(url, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch (e) {
    if (signal?.aborted) throw new RenderFailure('timeout', 'Took too long.')
    throw new RenderFailure('network', e instanceof Error ? 'No connection to the workbench server.' : String(e))
  }
  if (!r.ok) {
    let kind = 'error',
      message = `${r.status} ${r.statusText}`
    try {
      const d = (await r.json()).detail
      if (d && typeof d === 'object' && 'kind' in d) ({ kind, message } = d as { kind: string; message: string })
      else if (typeof d === 'string') message = d
      else if (r.status === 422) message = 'The request was not understood.'
    } catch {
      /* not json */
    }
    throw new RenderFailure(kind, message)
  }
  return r.json() as Promise<T>
}

export const renderApi = {
  status: () => call<RenderStatus>('/api/render/status'),
  /** Holds `key` in the server's memory (empty: forgets it); the answer is the status, never the key. */
  setKey: (key: string) => call<RenderStatus>('/api/render/key', { key }),
  lookup: (figures: RenderSpec[]) =>
    call<{ figures: { key: string; url: string | null; half: number | null }[] }>('/api/render/lookup', { figures }),
  render: (
    body: RenderSpec & {
      summary: PoseSummary | null
      half: number
      overhead: string
      side: string | null
      target: [number, number] | null
      fresh?: boolean
    },
    signal?: AbortSignal,
  ) => call<Rendered & { cached: boolean }>('/api/render', body, signal),
}

/** A figure's identity on this side: the same spec, the same string. */
export const specKey = (s: RenderSpec) =>
  JSON.stringify([s.type, s.aid, s.height, s.pose, s.style.trim(), s.note.trim()])

/** Runs `job` over `items`, at most `limit` at a time, in order of start; resolves when all have settled. */
export async function pool<T>(items: T[], limit: number, job: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++]
      try {
        await job(item)
      } catch {
        /* each job reports its own failure */
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
}
