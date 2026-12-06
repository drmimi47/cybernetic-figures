import { NAME } from '../brand'
import { CRIT, US, type Axes, type Tool } from './data'
import { scales } from './layout'

/** Where it stands' editor, its pure parts (TEMPORARY, dev only: the editor is positioning/editor.tsx, loaded by
 *  sections/Positioning.tsx only in dev with `?edit` in the address). A point's place is kept in the data's own
 *  units, a reading 0 to 10 on each of the chart's two axes; the result is printed in data.ts's exact shape. */

/** The edits: each moved tool's two readings on the axes shown, and the tools taken out. */
export interface EditState {
  pos: Record<string, { x: number; y: number }>
  removed: string[]
}

export const EMPTY: EditState = { pos: {}, removed: [] }

export const STORE_KEY = 'ke.positioning.edit.v1'

export const clamp10 = (v: number) => Math.max(0, Math.min(10, v))
export const round2 = (v: number) => Math.round(v * 100) / 100

/** A point in the chart's px at width W to its two readings, clamped to 0..10 and rounded to 2 decimals. */
export function pxToData(W: number, x: number, y: number) {
  const s = scales(W)
  return { x: round2(clamp10(s.vx(x))), y: round2(clamp10(s.vy(y))) }
}

/** Two readings to the chart's px at width W. */
export function dataToPx(W: number, x: number, y: number) {
  const s = scales(W)
  return { x: s.sx(x), y: s.sy(y) }
}

/** A point's px kept inside the plot area (readings 0 to 10) at width W. */
export function clampPx(W: number, x: number, y: number) {
  const { box } = scales(W)
  return { x: Math.max(box.x0, Math.min(box.x1, x)), y: Math.max(box.y0, Math.min(box.y1, y)) }
}

/** A reading moved by a step (arrow keys), kept in 0..10. */
export const nudge = (v: number, d: number) => round2(clamp10(v + d))

/** The tools with the edits applied: moved readings replaced, removed tools left out, every other field kept. */
export function applyEdits(tools: readonly Tool[], ax: Axes, st: EditState): Tool[] {
  const gone = new Set(st.removed)
  return tools
    .filter((t) => !gone.has(t.id))
    .map((t) => {
      const p = st.pos[t.id]
      if (!p) return t
      const s = t.s.slice()
      s[CRIT[ax.x].i] = p.x
      s[CRIT[ax.y].i] = p.y
      return { ...t, s }
    })
}

const q = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
const str = (s: string) => (s === NAME ? 'NAME' : q(s))
const num = (v: number) => String(round2(v))

/** One tool as data.ts writes it: `T(id, name, label, short, kind, one, [readings], [aims]?)`. */
export function toolLine(t: Tool): string {
  const id = t.id === US ? 'US' : q(t.id)
  const args = [id, str(t.name), str(t.label), str(t.short), q(t.kind), q(t.one), `[${t.s.map(num).join(', ')}]`]
  if (t.aim) args.push(`[${t.aim.map(q).join(', ')}]`)
  return `  T(${args.join(', ')}),`
}

/** The TOOLS block for data.ts, to paste over the old one. */
export const toSnippet = (tools: readonly Tool[]) =>
  `export const TOOLS: readonly Tool[] = [\n${tools.map(toolLine).join('\n')}\n]`

/** The edits as plain data, for `window.__positioningEdit` and the main session. */
export function report(tools: readonly Tool[], ax: Axes, st: EditState) {
  const out = applyEdits(tools, ax, st)
  return {
    axes: ax,
    units: 'readings 0 to 10, as data.ts stores them',
    moved: Object.entries(st.pos)
      .filter(([id]) => !st.removed.includes(id))
      .map(([id, p]) => {
        const t = tools.find((u) => u.id === id)
        return {
          id,
          from: t ? { [ax.x]: t.s[CRIT[ax.x].i], [ax.y]: t.s[CRIT[ax.y].i] } : null,
          to: { [ax.x]: p.x, [ax.y]: p.y },
        }
      }),
    removed: st.removed.slice(),
    points: out.map((t) => ({ id: t.id, [ax.x]: t.s[CRIT[ax.x].i], [ax.y]: t.s[CRIT[ax.y].i] })),
    tools: out,
    snippet: toSnippet(out),
  }
}

/** A stored state, checked; anything else is the empty state. */
export function parseState(raw: string | null): EditState {
  if (!raw) return EMPTY
  try {
    const v = JSON.parse(raw) as Partial<EditState>
    const pos: EditState['pos'] = {}
    if (v && typeof v.pos === 'object' && v.pos)
      for (const [id, p] of Object.entries(v.pos))
        if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) pos[id] = { x: clamp10(p.x), y: clamp10(p.y) }
    const removed = Array.isArray(v?.removed) ? v.removed.filter((id): id is string => typeof id === 'string') : []
    return { pos, removed }
  } catch {
    return EMPTY
  }
}

export const isEmpty = (st: EditState) => !Object.keys(st.pos).length && !st.removed.length

export function loadState(): EditState {
  try {
    return parseState(localStorage.getItem(STORE_KEY))
  } catch {
    return EMPTY
  }
}

/** Saved under STORE_KEY; the empty state removes the key, so a reset leaves nothing behind. */
export function saveState(st: EditState) {
  try {
    if (isEmpty(st)) localStorage.removeItem(STORE_KEY)
    else localStorage.setItem(STORE_KEY, JSON.stringify(st))
  } catch {
    // storage blocked: the arrangement lasts until the page reloads
  }
}
