import { useEffect, useRef, type KeyboardEvent, type MouseEvent } from 'react'
import type { Population } from '../api'
import { participantName } from '../sense/reports'
import { typeLabel, type UserTypeId } from '../userTypes'
import { EyeIcon, TrashIcon } from './icons'

/** How a row click selects: one seed, Ctrl / Cmd toggles one, Shift a range. */
export type RowPick = 'one' | 'toggle' | 'range'

const rowPick = (e: MouseEvent | KeyboardEvent): RowPick =>
  e.shiftKey ? 'range' : e.ctrlKey || e.metaKey ? 'toggle' : 'one'

/** Seed list panel: one row per seed (its name and participant type, e.g. Perceptant 3 · Adult, ADR
 *  0114, or Seed), with a visibility and a delete
 *  button. Click selects a seed, Ctrl / Cmd-click toggles one, Shift-click selects a range; the
 *  selection is the plan's (ADR 0036, 0037, 0040, 0049). A selected row's eye and bin act on every
 *  selected seed; pressing an eye and dragging over other rows shows or hides them all as it did the
 *  first, as in Photoshop's layers (ADR 0073). */
export function SeedList({
  population,
  types,
  aids,
  selected,
  hidden,
  onRow,
  onVisible,
  onDelete,
}: {
  population: Population
  types: (UserTypeId | null)[]
  /** Per seed: uses a mobility aid. */
  aids: boolean[]
  selected: ReadonlySet<number>
  /** Seeds not drawn on the plan. */
  hidden: ReadonlySet<number>
  onRow: (i: number, how: RowPick) => void
  /** Show (true) or hide these seeds. */
  onVisible: (ids: number[], show: boolean) => void
  onDelete: (ids: number[]) => void
}) {
  // an eye pressed and held: whether the rows dragged over are shown or hidden, and the last row reached;
  // null when none is
  const painting = useRef<{ show: boolean; at: number } | null>(null)
  // a press has already acted: the click that follows it does not (a click with no press is the keyboard's)
  const pressed = useRef(false)
  useEffect(() => {
    const end = () => (painting.current = null)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    return () => {
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
  }, [])
  // the first seed selected (on the plan too) scrolls into view within the list, which scrolls on its own
  // (ADR 0106); only the list, so the panel stays on the Participant type card under it
  const list = useRef<HTMLDivElement>(null)
  const first = Math.min(...selected)
  useEffect(() => {
    const row = list.current?.children[first] as HTMLElement | undefined
    const box = list.current?.closest<HTMLElement>('.hud-body')
    if (!row || !box) return
    const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
    if (top < box.scrollTop) box.scrollTo({ top, behavior: 'smooth' })
    else if (top + row.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTo({ top: top + row.offsetHeight - box.clientHeight, behavior: 'smooth' })
  }, [first])
  // a row's buttons act on the selection when the row is in it, else on the row alone
  const group = (i: number) => (selected.has(i) ? [...selected] : [i])
  if (!population.placements.length) return <p className="muted hint mono">no seeds placed</p>
  return (
    <div className="seed-list" role="listbox" aria-multiselectable ref={list}>
      {population.placements.map((_, i) => {
        const off = hidden.has(i)
        return (
          <div
            key={i}
            role="option"
            tabIndex={0}
            aria-selected={selected.has(i)}
            className={`seed-row${selected.has(i) ? ' selected' : ''}${off ? ' hidden' : ''}`}
            onClick={(e) => onRow(i, rowPick(e))}
            onPointerEnter={() => {
              // every row from the last one reached, so a fast drag skips none
              const p = painting.current
              if (!p) return
              const lo = Math.min(p.at, i),
                hi = Math.max(p.at, i)
              const ids = Array.from({ length: hi - lo + 1 }, (_, k) => lo + k).filter((j) => hidden.has(j) === p.show)
              painting.current = { ...p, at: i }
              if (ids.length) onVisible(ids, p.show)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onRow(i, rowPick(e))
              }
            }}
            title="Click to select · Ctrl / Cmd-click to add or remove · Shift-click for a range"
          >
            <span className="who">
              {types[i] ? (
                <>
                  {participantName(types, i)}
                  <span className="muted"> · {typeLabel(types[i])}</span>
                </>
              ) : (
                typeLabel(null)
              )}
              {aids[i] && <span className="muted aid"> · mobility aid</span>}
            </span>
            <button
              className={`row-btn${off ? ' off' : ''}`}
              aria-pressed={!off}
              aria-label={off ? 'Show seed' : 'Hide seed'}
              title={`${off ? 'Show on the plan' : 'Hide from the plan'}${selected.has(i) && selected.size > 1 ? `: the ${selected.size} selected` : ''}; drag over other rows to ${off ? 'show' : 'hide'} them too`}
              onPointerDown={(e) => {
                if (e.button !== 0) return
                e.preventDefault() // no text selection or focus while painting
                e.currentTarget.releasePointerCapture(e.pointerId) // a touch's rows still see it pass
                painting.current = { show: off, at: i }
                pressed.current = true
                onVisible(group(i), off)
              }}
              onClick={(e) => {
                e.stopPropagation()
                if (!pressed.current) onVisible(group(i), off) // the keyboard
                pressed.current = false
              }}
            >
              <EyeIcon off={off} />
            </button>
            <button
              className="row-btn delete"
              aria-label="Delete seed"
              title={`Delete from the arrangement${selected.has(i) && selected.size > 1 ? `: the ${selected.size} selected` : ''}`}
              onClick={(e) => {
                e.stopPropagation()
                onDelete(group(i))
              }}
            >
              <TrashIcon />
            </button>
          </div>
        )
      })}
    </div>
  )
}
