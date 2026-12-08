import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { NavLink, useLocation } from 'react-router-dom'
import {
  BookOpenIcon,
  ChartBarIcon,
  Cog6ToothIcon,
  CpuChipIcon,
  PresentationChartLineIcon,
  QuestionMarkCircleIcon,
  StarIcon,
} from '@heroicons/react/24/outline'
import { useSettingsStore } from '../../store/useSettingsStore'
import { useStockStore } from '../../store/useStockStore'

const MotionSpan = motion.span

const nav = [
  { to: '/', label: 'Dashboard', icon: ChartBarIcon, shortcut: 'D' },
  { to: '/chart', label: 'Chart', icon: PresentationChartLineIcon, shortcut: null },
  { to: '/watchlist', label: 'Watchlist', icon: StarIcon, shortcut: 'W' },
  { to: '/journal', label: 'Journal', icon: BookOpenIcon, shortcut: 'J' },
  { to: '/settings', label: 'Settings', icon: Cog6ToothIcon, shortcut: null },
]

function NavTooltip({ label, shortcutHint, showShortcut = true, children }) {
  const isMac =
    typeof navigator !== 'undefined' && navigator.platform.toUpperCase().includes('MAC')
  const mod = isMac ? '⌘' : 'Ctrl'

  const [visible, setVisible] = useState(false)
  const timerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

  const onEnter = () => {
    timerRef.current = window.setTimeout(() => setVisible(true), 500)
  }
  const onLeave = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = null
    setVisible(false)
  }

  const sub = showShortcut && shortcutHint ? `${mod}+${shortcutHint}` : null

  return (
    <div
      className="relative flex w-full justify-center"
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      {children}
      {visible ? (
        <div
          role="tooltip"
          className="pointer-events-none absolute left-full top-1/2 z-[60] ml-3 min-w-max -translate-y-1/2 rounded-md bg-[#21262D] px-2.5 py-1.5 text-xs text-white shadow-lg"
        >
          <span className="font-medium text-white">{label}</span>
          {sub ? <span className="ml-1.5 text-muted">{sub}</span> : null}
        </div>
      ) : null}
    </div>
  )
}

export function Sidebar() {
  const location = useLocation()
  const showKeyboardHints = useSettingsStore((s) => s.showKeyboardHints)
  const chatDrawerOpen = useStockStore((s) => s.chatDrawerOpen)
  const setChatDrawerOpen = useStockStore((s) => s.setChatDrawerOpen)
  const setKeyboardHelpOpen = useStockStore((s) => s.setKeyboardHelpOpen)

  const chatActive = location.pathname === '/chat' || chatDrawerOpen

  const [helpTip, setHelpTip] = useState(false)
  const helpTimerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (helpTimerRef.current) window.clearTimeout(helpTimerRef.current)
    }
  }, [])

  const helpEnter = () => {
    helpTimerRef.current = window.setTimeout(() => setHelpTip(true), 500)
  }
  const helpLeave = () => {
    if (helpTimerRef.current) window.clearTimeout(helpTimerRef.current)
    helpTimerRef.current = null
    setHelpTip(false)
  }

  return (
    <aside className="fixed left-0 top-0 z-30 flex h-screen w-16 flex-col border-r border-navy-border bg-navy/90 backdrop-blur-md">
      <div className="flex h-14 items-center justify-center border-b border-navy-border font-mono text-lg font-semibold text-teal drop-shadow-[0_0_10px_rgba(0,180,216,0.35)]">
        SS
      </div>
      <nav className="flex flex-1 flex-col items-center gap-1 py-4">
        {nav.map(({ to, label, icon: Icon, shortcut }) => (
          <NavTooltip
            key={to}
            label={label}
            shortcutHint={shortcut}
            showShortcut={showKeyboardHints}
          >
            <NavLink
              to={to}
              title={label}
              className={({ isActive }) =>
                [
                  'relative flex h-11 w-full items-center justify-center border-l-2 transition-colors',
                  isActive
                    ? 'border-teal text-teal drop-shadow-[0_0_10px_rgba(0,180,216,0.45)]'
                    : 'border-transparent text-muted hover:text-white',
                ].join(' ')
              }
            >
              {location.pathname === to ? (
                <motion.span
                  layoutId="sidebar-active-pill"
                  className="absolute inset-y-1 left-1 right-1 rounded-md bg-teal/10"
                  transition={{ type: 'spring', stiffness: 460, damping: 35 }}
                />
              ) : null}
              <MotionSpan
                className="relative z-10 flex items-center justify-center"
                whileHover={{ x: 2, scale: 1.08 }}
                whileTap={{ scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              >
                <Icon className="h-6 w-6" aria-hidden />
                <span className="sr-only">{label}</span>
              </MotionSpan>
            </NavLink>
          </NavTooltip>
        ))}

        <NavTooltip label="Chat" shortcutHint="Shift+C" showShortcut={showKeyboardHints}>
          <button
            type="button"
            title="Chat"
            onClick={() => setChatDrawerOpen(true)}
            className={[
              'flex h-11 w-full items-center justify-center border-l-2 transition-colors',
              chatActive
                ? 'border-teal text-teal drop-shadow-[0_0_10px_rgba(0,180,216,0.45)]'
                : 'border-transparent text-muted hover:text-white',
            ].join(' ')}
          >
            <MotionSpan
              className="flex items-center justify-center"
              whileHover={{ x: 2, scale: 1.08 }}
              whileTap={{ scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
            >
              <CpuChipIcon className="h-6 w-6" aria-hidden />
              <span className="sr-only">Chat</span>
            </MotionSpan>
          </button>
        </NavTooltip>
      </nav>

      <div className="border-t border-navy-border p-2">
        <div
          className="relative flex min-h-[44px] w-full items-center justify-center"
          onMouseEnter={helpEnter}
          onMouseLeave={helpLeave}
        >
          <button
            type="button"
            onClick={() => setKeyboardHelpOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-md text-muted transition hover:bg-navy-card hover:text-teal"
            aria-label="Keyboard shortcuts"
          >
            <QuestionMarkCircleIcon className="h-6 w-6" aria-hidden />
          </button>
          {helpTip ? (
            <div
              role="tooltip"
              className="pointer-events-none absolute left-full top-1/2 z-[60] ml-3 min-w-max -translate-y-1/2 rounded-md bg-[#21262D] px-2.5 py-1.5 text-xs text-white shadow-lg"
            >
              Keyboard shortcuts (?)
            </div>
          ) : null}
        </div>
      </div>
    </aside>
  )
}
