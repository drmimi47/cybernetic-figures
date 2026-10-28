import type { ReactNode } from 'react'

/** A step panel's tabs: its options, what the step found or made (ADR 0076, 0096), and Populate's Weights
 *  (ADR 0111). */
export type PanelTab = 'config' | 'results' | 'weights'
const LABEL: Record<PanelTab, string> = { config: 'Configuration', results: 'Results', weights: 'Weights' }

/** The tabs over a step's panel, Configuration and Results (Parse) or those and Weights (Populate, `tabs`),
 *  and `aside` at the end while there is one (Populate's roll count). History is removed (ADR 0107). */
export function PanelTabs({
  tab,
  onTab,
  aside,
  tabs = ['config', 'results'],
}: {
  tab: PanelTab
  onTab: (t: PanelTab) => void
  aside?: ReactNode
  tabs?: PanelTab[]
}) {
  return (
    <div className="panel-tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t}
          role="tab"
          aria-selected={tab === t}
          className={`panel-tab${tab === t ? ' on' : ''}`}
          onClick={() => onTab(t)}
        >
          {LABEL[t]}
        </button>
      ))}
      {aside}
    </div>
  )
}
