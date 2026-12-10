import { NavLink } from 'react-router-dom'
import { LightBulbIcon, ArrowTrendingUpIcon, BookOpenIcon, ChartBarIcon, ChatBubbleLeftRightIcon, Cog6ToothIcon, CommandLineIcon, PresentationChartLineIcon, Squares2X2Icon, StarIcon } from '@heroicons/react/24/outline'
import { useStockStore } from '../../store/useStockStore'

const links = [
  { to:'/', label:'Overview', mobile:'Home', icon:Squares2X2Icon, end:true },
  { to:'/opportunities', label:'News opportunities', mobile:'News', icon:LightBulbIcon },
  { to:'/movers', label:'Market movers', mobile:'Movers', icon:ArrowTrendingUpIcon },
  { to:'/chart', label:'Charts & research', mobile:'Charts', icon:PresentationChartLineIcon },
  { to:'/watchlist', label:'Watchlist', mobile:'Watchlist', icon:StarIcon },
  { to:'/journal', label:'Trade journal', mobile:'Journal', icon:BookOpenIcon },
  { to:'/models', label:'Model Manager', mobile:'Models', icon:CommandLineIcon },
  { to:'/chat', label:'AI research', mobile:'AI', icon:ChatBubbleLeftRightIcon },
]

export function Sidebar() {
  const setKeyboardHelpOpen = useStockStore((s) => s.setKeyboardHelpOpen)
  return <>
    <aside className="app-sidebar">
      <NavLink to="/" aria-label="StockSense home" className="brand-lockup">
        <span className="brand-mark"><ChartBarIcon className="h-6 w-6" /></span>
        <span className="sidebar-label"><span className="block text-[17px] font-semibold tracking-tight text-white">StockSense<span className="text-teal">.</span></span><span className="mt-0.5 block text-[10px] font-medium uppercase tracking-[.2em] text-muted">Research workspace</span></span>
      </NavLink>
      <div className="sidebar-label px-6 pb-3 pt-9 text-[10px] font-semibold uppercase tracking-[.18em] text-muted">Workspace</div>
      <nav aria-label="Main navigation" className="sidebar-links">
        {links.map(({ to,label,icon:Icon,end }) => <NavLink key={to} to={to} end={end} title={label} className={({isActive}) => `sidebar-link ${isActive ? 'is-active' : ''}`}>
          <Icon className="h-5 w-5 shrink-0" aria-hidden /><span className="sidebar-label">{label}</span>
        </NavLink>)}
      </nav>
      <div className="mt-auto px-3 pb-5">
        <div className="sidebar-label mb-5 rounded-xl border border-navy-border bg-white/[.02] p-4"><span className="mb-2 block text-xs font-medium text-white">Built for better questions.</span><p className="text-[11px] leading-relaxed text-muted">Explore the move. Read the evidence. Keep your perspective.</p></div>
        <NavLink to="/settings" title="Settings" className={({isActive}) => `sidebar-link ${isActive ? 'is-active' : ''}`}><Cog6ToothIcon className="h-5 w-5 shrink-0" /><span className="sidebar-label">Settings</span></NavLink>
        <button type="button" aria-label="Keyboard shortcuts" onClick={() => setKeyboardHelpOpen(true)} className="sidebar-link w-full"><CommandLineIcon className="h-5 w-5 shrink-0" /><span className="sidebar-label">Keyboard shortcuts <kbd className="ml-auto text-[10px]">?</kbd></span></button>
        <div className="sidebar-label mt-5 flex items-center gap-2 border-t border-navy-border px-3 pt-5 text-[10px] text-muted"><span className="h-1.5 w-1.5 rounded-full bg-teal" />Personal research · v0.2</div>
      </div>
    </aside>
    <nav aria-label="Mobile navigation" className="mobile-nav">{links.filter((link) => !['/chat','/models'].includes(link.to)).map(({to,mobile,icon:Icon,end}) => <NavLink key={to} to={to} end={end} className={({isActive}) => `mobile-nav-link ${isActive ? 'is-active' : ''}`}><Icon className="h-5 w-5" aria-hidden /><span>{mobile}</span></NavLink>)}</nav>
  </>
}
