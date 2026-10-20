import type { KeyboardEvent, MouseEvent } from 'react'
import type { Population } from '../api'
import { typeLabel, type UserTypeId } from '../userTypes'
import { EyeIcon, TrashIcon } from './icons'

/** How a row click selects: one seed, Ctrl / Cmd toggles one, Shift a range. */
export type RowPick = 'one' | 'toggle' | 'range'

const rowPick = (e: MouseEvent | KeyboardEvent): RowPick =>
  e.shiftKey ? 'range' : e.ctrlKey || e.metaKey ? 'toggle' : 'one'

/** Seed list panel: one row per seed (its participant type, or Seed), with a visibility and a delete
 *  button. Click selects a seed, Ctrl / Cmd-click toggles one, Shift-click selects a range; the
 *  selection is the plan's (ADR 0036, 0037, 0040, 0049). */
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
  onVisible: (i: number) => void
  onDelete: (i: number) => void
}) {
  if (!population.placements.length) return <p className="muted hint mono">no seeds placed</p>
  return (
    <div className="seed-list" role="listbox" aria-multiselectable>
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
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onRow(i, rowPick(e))
              }
            }}
            title="Click to select · Ctrl / Cmd-click to add or remove · Shift-click for a range"
          >
            <span className="who">
              {typeLabel(types[i])}
              {aids[i] && <span className="muted aid"> · mobility aid</span>}
            </span>
            <button
              className={`row-btn${off ? ' off' : ''}`}
              aria-pressed={!off}
              aria-label={off ? 'Show seed' : 'Hide seed'}
              title={off ? 'Show on the plan' : 'Hide from the plan'}
              onClick={(e) => {
                e.stopPropagation()
                onVisible(i)
              }}
            >
              <EyeIcon off={off} />
            </button>
            <button
              className="row-btn delete"
              aria-label="Delete seed"
              title="Delete from the arrangement"
              onClick={(e) => {
                e.stopPropagation()
                onDelete(i)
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
