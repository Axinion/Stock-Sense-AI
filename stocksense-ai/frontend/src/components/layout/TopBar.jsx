import { XMarkIcon, MagnifyingGlassIcon, Cog6ToothIcon } from '@heroicons/react/24/outline'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAIStatus } from '../../hooks/useAIStatus'
import { useResolvedTicker } from '../../hooks/useResolvedTicker'
import { useSettingsStore } from '../../store/useSettingsStore'
import { useStockStore } from '../../store/useStockStore'

const RECENT_KEY = 'recent_searches'

function readRecent() {
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

function writeRecent(list) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 5)))
  } catch {
    /* ignore */
  }
}

function pushRecent(ticker) {
  const t = String(ticker || '')
    .trim()
    .toUpperCase()
  if (!t) return
  const next = [t, ...readRecent().filter((x) => x !== t)].slice(0, 5)
  writeRecent(next)
}

function getEasternMarketStatus() { return { label: 'Completed daily snapshots', variant: 'closed' } }

function formatNyClock(date) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(date)
}

function aiTooltip({ activeService, model, loading }) {
  if (loading) return 'Checking AI services…'
  if (activeService === 'demo') return 'Simulated AI demo'
  if (activeService === 'groq') return `Groq configured · ${model || 'cloud model'}`
  if (activeService === 'ollama') return 'Ollama · Mistral 7B'
  if (model) return `AI offline (last: ${model})`
  return 'AI offline — set GROQ_API_KEY or start Ollama'
}

export function TopBar() {
  const navigate = useNavigate()
  const location = useLocation()
  const setActiveTicker = useStockStore((s) => s.setActiveTicker)
  const setHasSelectedStock = useStockStore((s) => s.setHasSelectedStock)
  const setSearchFocusHandler = useStockStore((s) => s.setSearchFocusHandler)
  const setSearchBlurHandler = useStockStore((s) => s.setSearchBlurHandler)
  const activeTicker = useStockStore((s) => s.activeTicker)
  const hasSelectedStock = useStockStore((s) => s.hasSelectedStock)
  const defaultTicker = useSettingsStore((s) => s.defaultTicker)
  const resolvedTicker = useResolvedTicker()

  const ai = useAIStatus()
  const inputRef = useRef(null)
  const wrapRef = useRef(null)

  const [query, setQuery] = useState('')
  const [focused, setFocused] = useState(false)
  const [recent, setRecent] = useState(() => readRecent())
  const [now, setNow] = useState(() => new Date())
  const [market, setMarket] = useState(() => getEasternMarketStatus())

  useEffect(() => {
    const id = window.setInterval(() => {
      const d = new Date()
      setNow(d)
      setMarket(getEasternMarketStatus(d))
    }, 1000)
    return () => window.clearInterval(id)
  }, [])

  const focusSearch = useCallback(() => {
    inputRef.current?.focus()
  }, [])

  const blurSearch = useCallback(() => {
    inputRef.current?.blur()
  }, [])

  useEffect(() => {
    setSearchFocusHandler(focusSearch)
    setSearchBlurHandler(blurSearch)
    return () => {
      setSearchFocusHandler(null)
      setSearchBlurHandler(null)
    }
  }, [blurSearch, focusSearch, setSearchBlurHandler, setSearchFocusHandler])

  useEffect(() => {
    const onDocMouseDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setFocused(false)
      }
    }
    document.addEventListener('mousedown', onDocMouseDown)
    return () => document.removeEventListener('mousedown', onDocMouseDown)
  }, [])

  const submitTicker = useCallback(
    (t) => {
      const sym = String(t || '')
        .trim()
        .toUpperCase()
      if (!sym) return
      pushRecent(sym)
      setRecent(readRecent())
      setActiveTicker(sym)
      setHasSelectedStock(true)
      setQuery(sym)
      navigate('/chart')
      setFocused(false)
    },
    [navigate, setActiveTicker, setHasSelectedStock],
  )

  const onKeyDown = (e) => {
    if (e.key !== 'Enter') return
    const t = query.trim().toUpperCase()
    if (!t) return
    submitTicker(t)
  }

  const searchValue =
    !focused && location.pathname === '/chart'
      ? (activeTicker ?? resolvedTicker) || ''
      : query

  const showRecent = focused && !query.trim() && recent.length > 0

  const dotClass =
    market.variant === 'open'
      ? 'bg-success'
      : market.variant === 'extended'
        ? 'bg-yellow-400'
        : 'bg-danger'

  const placeholder = focused ? 'Ticker, then Enter' : 'Search a ticker…'

  return (
    <header className="app-topbar">
      <div className="topbar-page"><span className="text-[10px] uppercase tracking-[.16em] text-muted">Workspace</span><span className="mt-0.5 block text-sm font-semibold text-white">{{ '/':'Overview', '/movers':'Market movers', '/models':'Model Manager', '/opportunities':'News opportunities', '/chart':'Charts & research', '/watchlist':'Watchlist', '/journal':'Trade journal', '/chat':'AI research', '/settings':'Settings' }[location.pathname] || 'Research'}</span></div>
      <div ref={wrapRef} className="topbar-search relative flex min-w-0 items-center">
        <MagnifyingGlassIcon className="pointer-events-none absolute left-3.5 h-4 w-4 text-muted" aria-hidden />
        <input
          ref={inputRef}
          type="text"
          value={searchValue}
          onChange={(e) => setQuery(e.target.value.toUpperCase())}
          onKeyDown={onKeyDown}
          onFocus={() => {
            setFocused(true)
            setRecent(readRecent())
            if (location.pathname === '/chart')
              setQuery((activeTicker ?? resolvedTicker) || '')
          }}
          onBlur={() => {
            window.setTimeout(() => {
              if (!wrapRef.current?.contains(document.activeElement)) {
                setFocused(false)
              }
            }, 0)
          }}
          placeholder={placeholder}
          className="h-11 w-full rounded-xl border border-navy-border bg-white/[.025] pl-10 pr-9 text-sm text-white placeholder:text-muted outline-none transition focus:border-teal/60 focus:ring-2 focus:ring-teal/10"
          aria-label="Search ticker"
        />
        <kbd className="pointer-events-none absolute right-3 rounded border border-navy-border px-1.5 text-[11px] text-muted">/</kbd>
        {showRecent ? (
          <div
            className="absolute left-0 top-[calc(100%+8px)] z-[60] w-full overflow-hidden rounded-lg border border-[#21262D] bg-[#161B22] shadow-xl"
            role="listbox"
            aria-label="Recent searches"
          >
            <ul className="max-h-56 overflow-y-auto py-1">
              {recent.map((t) => (
                <li key={t} className="flex items-center gap-1 px-2 py-1.5">
                  <button
                    type="button"
                    className="min-w-0 flex-1 truncate text-left font-mono text-sm text-white hover:text-teal"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => submitTicker(t)}
                  >
                    {t}
                  </button>
                  <button
                    type="button"
                    className="shrink-0 rounded border border-navy-border px-2 py-0.5 text-xs text-muted hover:border-teal hover:text-teal"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => submitTicker(t)}
                    aria-label={`Go to ${t}`}
                  >
                    →
                  </button>
                </li>
              ))}
            </ul>
            <div className="border-t border-[#21262D] p-2">
              <button
                type="button"
                className="w-full rounded-md py-1.5 text-xs text-muted hover:bg-navy hover:text-white"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  writeRecent([])
                  setRecent([])
                }}
              >
                Clear history
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {location.pathname === '/chart' && hasSelectedStock ? (
        <div className="hidden max-w-[min(100%,11rem)] shrink-0 xl:flex items-center gap-2 rounded-full border border-teal/60 bg-gradient-to-r from-navy to-[#14202a] px-3 py-1 sm:max-w-none">
          <span className="text-xs text-muted">Viewing:</span>
          <span className="font-mono text-sm font-semibold text-teal">{resolvedTicker}</span>
          <button
            type="button"
            title="Clear and go to dashboard"
            onClick={() => {
              setActiveTicker(defaultTicker)
              setHasSelectedStock(false)
              navigate('/')
            }}
            className="rounded p-0.5 text-muted hover:bg-navy-border hover:text-white"
            aria-label="Clear viewing ticker"
          >
            <XMarkIcon className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      <div className="topbar-status flex items-center gap-3">
        <span className="flex items-center gap-1.5" title={aiTooltip(ai)}>
          <span
            className={`h-2 w-2 rounded-full ${
              ai.loading
                ? 'bg-muted'
                : ai.activeService === 'groq'
                  ? 'bg-success'
                  : ai.activeService === 'ollama'
                    ? 'bg-yellow-400'
                    : 'bg-danger'
            }`}
            aria-hidden
          />
          <span className="sr-only">{aiTooltip(ai)}</span>
        </span>
        <time className="hidden text-xs text-muted xl:block" dateTime={now.toISOString()}>
          {formatNyClock(now)} ET
        </time>
        <div className="hidden items-center gap-2 rounded-full border border-navy-border bg-white/[.02] px-3 py-1.5 2xl:flex">
          <span className={`h-2 w-2 rounded-full ${dotClass}`} aria-hidden />
          <span className="text-xs font-medium text-white">{market.label}</span>
        </div>
        <Link to="/settings" aria-label="Settings" title="Settings" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-navy-border text-muted hover:border-teal/40 hover:text-teal"><Cog6ToothIcon className="h-5 w-5" /></Link>
      </div>
    </header>
  )
}
