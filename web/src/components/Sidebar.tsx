import { SUBTITLE, TITLE } from '../brand'
import { BuildIcon, ChevronIcon, HomeIcon, SidebarIcon, SupportIcon } from './icons'

/** The app's left bar (ADR 0076): the title and subtitle (ADR 0114), Home (a placeholder), Build (the workbench: Parse, Syntax,
 *  Populate, Render, Sense), and Support at the foot; collapsed, the icons only. Room for pages to come (home page,
 *  support, sign-in). */
export function Sidebar({ collapsed, onCollapse }: { collapsed: boolean; onCollapse: (c: boolean) => void }) {
  return (
    <aside className={`sidebar${collapsed ? ' collapsed' : ''}`} aria-label="Main">
      <div className="side-head">
        {!collapsed && <span className="side-brand">{TITLE}</span>}
        <button
          className="side-toggle"
          onClick={() => onCollapse(!collapsed)}
          aria-label={collapsed ? 'Expand the sidebar' : 'Collapse the sidebar'}
          title={collapsed ? 'Expand' : 'Collapse'}
        >
          <SidebarIcon open={collapsed} />
        </button>
      </div>
      {!collapsed && <p className="side-sub">{SUBTITLE}</p>}
      <nav className="side-nav">
        <a className="side-item soon" aria-disabled title="Home (coming later)">
          <HomeIcon />
          {!collapsed && <span>Home</span>}
        </a>
        <a className="side-item on" aria-current="page" title={collapsed ? 'Build' : undefined}>
          <BuildIcon />
          {!collapsed && <span>Build</span>}
        </a>
      </nav>
      <div className="side-foot">
        <a className="side-item soon" aria-disabled title="Support (coming later)">
          <SupportIcon />
          {!collapsed && (
            <>
              <span>Support</span>
              <ChevronIcon />
            </>
          )}
        </a>
      </div>
    </aside>
  )
}
