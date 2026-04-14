import { ArrowPathIcon } from '@heroicons/react/24/outline'
import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useEffect, useState } from 'react'
import { useStockStore } from '../store/useStockStore'
import { AddTickerForm } from '../components/watchlist/AddTickerForm'
import { WatchlistCard } from '../components/watchlist/WatchlistCard'
import EmptyState from '../components/ui/EmptyState'
import SkeletonCard from '../components/ui/SkeletonCard'
import SuccessBurst from '../components/ui/SuccessBurst'
import { useWatchlist } from '../hooks/useWatchlist'

const MotionDiv = motion.div

function formatUpdatedAgo(ts) {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (s < 5) return 'just now'
  if (s < 60) return `${s}s ago`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  return `${h}h ago`
}

export default function WatchlistPage() {
  const {
    prices,
    loading,
    error,
    adding,
    addTicker,
    removeTicker,
    refresh,
    clearError,
    lastUpdatedAt,
  } = useWatchlist()

  const [flashTicker, setFlashTicker] = useState(null)
  const [refreshing, setRefreshing] = useState(false)
  const [tick, setTick] = useState(0)
  const [burst, setBurst] = useState(false)

  useEffect(() => {
    const id = window.setInterval(() => setTick((x) => x + 1), 1000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    useStockStore.getState().registerWatchlistRefresh(() => {
      void refresh()
    })
    return () => useStockStore.getState().registerWatchlistRefresh(null)
  }, [refresh])

  const onAdded = useCallback((t) => {
    setFlashTicker(t)
    window.setTimeout(() => setFlashTicker(null), 1200)
    setBurst(true)
    window.setTimeout(() => setBurst(false), 650)
  }, [])

  const manualRefresh = async () => {
    setRefreshing(true)
    try {
      await refresh()
    } finally {
      setRefreshing(false)
    }
  }

  void tick

  return (
    <div className="relative min-h-full overflow-hidden bg-navy p-6">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="ambient-orb absolute right-8 top-12 h-48 w-48 rounded-full bg-cyan-400/20" />
        <div
          className="ambient-orb absolute -left-10 bottom-16 h-40 w-40 rounded-full bg-indigo-400/20"
          style={{ animationDelay: '1.1s' }}
        />
      </div>
      <SuccessBurst show={burst} x="50%" y="18%" />
      <div className="mx-auto max-w-6xl">
        <div className="mb-2 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-white">⭐ My Watchlist</h1>
            <p className="mt-1 text-sm text-muted">Click any card to analyze</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted">
              Updated {formatUpdatedAgo(lastUpdatedAt)}
            </span>
            <button
              type="button"
              onClick={manualRefresh}
              disabled={refreshing || loading}
              className="rounded-full border border-navy-border p-2 text-muted hover:border-teal hover:text-teal disabled:opacity-40"
              aria-label="Refresh prices"
            >
              {refreshing ? (
                <span className="loading-dots text-teal">
                  <span />
                  <span />
                  <span />
                </span>
              ) : (
                <ArrowPathIcon className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>

        <AddTickerForm addTicker={addTicker} adding={adding} onAdded={onAdded} />

        {error ? (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-danger/40 bg-danger/10 px-4 py-2 text-sm text-danger">
            <span>{error}</span>
            <button
              type="button"
              onClick={clearError}
              className="shrink-0 text-xs underline hover:text-white"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {loading ? (
          <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <SkeletonCard key={i} type="watchlist-card" />
            ))}
          </div>
        ) : prices.length === 0 && !error ? (
          <div className="mt-16">
            <EmptyState
              icon="⭐"
              title="Watchlist empty"
              subtitle="Search for a ticker above and add it to your list."
            />
          </div>
        ) : (
          <MotionDiv layout className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-3">
            <AnimatePresence mode="popLayout">
              {prices.map((p, i) => (
                <WatchlistCard
                  key={p.ticker}
                  ticker={p.ticker}
                  price={p.price}
                  change_pct={p.change_pct}
                  direction={p.direction || 'flat'}
                  onRemove={removeTicker}
                  sparkDelayMs={i * 200}
                  flash={flashTicker === p.ticker}
                />
              ))}
            </AnimatePresence>
          </MotionDiv>
        )}
      </div>
    </div>
  )
}
