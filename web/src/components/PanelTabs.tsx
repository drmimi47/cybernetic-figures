import type { ReactNode } from 'react'

/** A step panel's tabs: its options, and what the step found or made (ADR 0076, 0096). */
export type PanelTab = 'config' | 'results'
const TABS: [PanelTab, string][] = [
  ['config', 'Configuration'],
  ['results', 'Results'],
]

/** The Configuration and Results tabs over a step's panel (Parse, Populate), and `aside` at the end while
 *  there is one (Populate's roll count). History is removed (ADR 0107). */
export function PanelTabs({ tab, onTab, aside }: { tab: PanelTab; onTab: (t: PanelTab) => void; aside?: ReactNode }) {
  return (
    <div className="panel-tabs" role="tablist">
      {TABS.map(([t, label]) => (
        <button
          key={t}
          role="tab"
          aria-selected={tab === t}
          className={`panel-tab${tab === t ? ' on' : ''}`}
          onClick={() => onTab(t)}
        >
          {label}
        </button>
      ))}
      {aside}
    </div>
  )
}
