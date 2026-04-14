import { AnimatePresence, motion as M } from 'framer-motion'
import { useMemo } from 'react'
import { useStockStore } from '../../store/useStockStore'
import ShortcutHint from './ShortcutHint'

function Row({ action, keys }) {
  return (
    <div className="grid grid-cols-[1fr_auto] gap-3 border-b border-[#21262D] py-2.5 text-sm last:border-b-0">
      <span className="text-muted">{action}</span>
      <span className="text-right">{keys}</span>
    </div>
  )
}

export default function KeyboardHelp() {
  const open = useStockStore((s) => s.keyboardHelpOpen)
  const setOpen = useStockStore((s) => s.setKeyboardHelpOpen)

  const isMac = typeof navigator !== 'undefined' && navigator.platform.toUpperCase().includes('MAC')
  const mod = isMac ? '⌘' : 'Ctrl'

  const navRows = useMemo(
    () => [
      { action: 'Go to Dashboard', keys: <ShortcutHint keys={[mod, 'D']} /> },
      { action: 'Go to Journal', keys: <ShortcutHint keys={[mod, 'J']} /> },
      { action: 'Go to Watchlist', keys: <ShortcutHint keys={[mod, 'W']} /> },
      { action: 'Focus search', keys: <ShortcutHint keys={['/']} /> },
      { action: 'Focus search (alternate)', keys: <ShortcutHint keys={[mod, 'K']} /> },
      {
        action: 'Toggle AI chat',
        keys: <ShortcutHint keys={[mod, 'C']} />,
      },
      { action: 'This help panel', keys: <ShortcutHint keys={['?']} /> },
    ],
    [mod],
  )

  const appRows = useMemo(
    () => [
      {
        action: 'Close overlays / blur search',
        keys: <ShortcutHint keys={['Esc']} />,
      },
    ],
    [],
  )

  const pageRows = useMemo(
    () => [
      {
        action: 'Refresh data (Journal / Watchlist / Chart)',
        keys: <ShortcutHint keys={['R']} />,
      },
      {
        action: 'Open Log Trade (Journal)',
        keys: <ShortcutHint keys={[mod, 'L']} />,
      },
      {
        action: 'Chart timeframe (1D → 5Y)',
        keys: <ShortcutHint keys={['1', '2', '3', '4', '5', '6']} />,
      },
    ],
    [mod],
  )

  return (
    <AnimatePresence>
      {open ? (
        <M.div
          key="keyboard-help-overlay"
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-[rgba(0,0,0,0.85)] p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="keyboard-shortcuts-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false)
          }}
        >
          <M.div
            className="max-h-[90vh] w-full max-w-[480px] overflow-y-auto rounded-2xl border border-[#21262D] bg-[#161B22] p-6 shadow-2xl"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            onMouseDown={(e) => e.stopPropagation()}
          >
        <h2 id="keyboard-shortcuts-title" className="text-lg font-semibold text-white">
          ⌨️ Keyboard Shortcuts
        </h2>

        <div className="mt-6">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
            Navigation
          </h3>
          <div className="rounded-lg border border-[#21262D] bg-navy/50 px-3">
            {navRows.map((r) => (
              <Row key={r.action} action={r.action} keys={r.keys} />
            ))}
          </div>
        </div>

        <div className="mt-6">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
            App
          </h3>
          <div className="rounded-lg border border-[#21262D] bg-navy/50 px-3">
            {appRows.map((r) => (
              <Row key={r.action} action={r.action} keys={r.keys} />
            ))}
          </div>
        </div>

        <div className="mt-6">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
            Page-specific
          </h3>
          <div className="rounded-lg border border-[#21262D] bg-navy/50 px-3">
            {pageRows.map((r) => (
              <Row key={r.action} action={r.action} keys={r.keys} />
            ))}
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-muted">
          Press <ShortcutHint keys={['?']} /> or <ShortcutHint keys={['Esc']} /> to close
        </p>
          </M.div>
        </M.div>
      ) : null}
    </AnimatePresence>
  )
}
