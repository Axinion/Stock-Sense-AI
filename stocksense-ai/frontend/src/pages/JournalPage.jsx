import { useEffect, useRef, useState } from 'react'
import TradeForm from '../components/journal/TradeForm'
import TradesTable from '../components/journal/TradesTable'
import PortfolioSummary from '../components/journal/PortfolioSummary'
import StatsBar from '../components/journal/StatsBar'
import PortfolioChart from '../components/journal/PortfolioChart'
import ExportButton from '../components/journal/ExportButton'
import Skeleton from '../components/ui/Skeleton'
import SkeletonCard from '../components/ui/SkeletonCard'
import SuccessBurst from '../components/ui/SuccessBurst'
import { useJournal } from '../hooks/useJournal'
import { useResolvedTicker } from '../hooks/useResolvedTicker'
import { useStockStore } from '../store/useStockStore'

export default function JournalPage() {
  const [formOpen, setFormOpen] = useState(false)
  const [editingTrade, setEditingTrade] = useState(null)
  const [burst, setBurst] = useState(false)
  const formOpenRef = useRef(false)

  const activeTicker = useResolvedTicker()
  const setActiveTicker = useStockStore((s) => s.setActiveTicker)
  const setHasSelectedStock = useStockStore((s) => s.setHasSelectedStock)

  useEffect(() => {
    formOpenRef.current = formOpen
  }, [formOpen])

  const {
    trades,
    portfolio,
    stats,
    loading,
    error,
    refreshingPortfolio,
    lastPortfolioAt,
    addTrade,
    updateTrade,
    deleteTrade,
    refreshPortfolio,
  } = useJournal()

  useEffect(() => {
    useStockStore.getState().registerJournalOpenTradeForm(() => { setEditingTrade(null); setFormOpen(true) })
    useStockStore.getState().registerJournalCloseTradeForm(() => {
      if (!formOpenRef.current) return false
      setFormOpen(false)
      return true
    })
    useStockStore.getState().registerJournalRefresh(() => {
      void refreshPortfolio()
    })
    return () => {
      useStockStore.getState().registerJournalOpenTradeForm(null)
      useStockStore.getState().registerJournalCloseTradeForm(null)
      useStockStore.getState().registerJournalRefresh(null)
    }
  }, [refreshPortfolio])

  if (loading) {
    return (
      <div className="relative overflow-hidden p-8">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="ambient-orb absolute -left-8 top-8 h-44 w-44 rounded-full bg-amber-300/10" />
          <div
            className="ambient-orb absolute right-10 bottom-8 h-48 w-48 rounded-full bg-teal/15"
            style={{ animationDelay: '1.3s' }}
          />
        </div>
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold text-white">📓 Trade journal</h1>
          <div className="flex items-center gap-2">
            <ExportButton />
            <button
              type="button"
              onClick={() => { setEditingTrade(null); setFormOpen(true) }}
              className="rounded-lg bg-teal px-5 py-2.5 text-sm font-semibold text-navy transition hover:bg-teal-light"
            >
              Log trade
            </button>
          </div>
        </div>
        <div className="mb-6 flex flex-wrap gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <SkeletonCard key={i} type="stat-box" />
          ))}
        </div>
        <div className="mb-8">
          <h2 className="mb-3 text-lg font-semibold text-white">📈 Position value (trade dates)</h2>
          <Skeleton height="220px" rounded="lg" />
        </div>
        <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-2">
          <SkeletonCard type="position-card" />
          <SkeletonCard type="position-card" />
        </div>
        <div className="my-8 flex items-center gap-4">
          <div className="h-px flex-1 bg-navy-border" />
          <span className="text-sm font-medium uppercase tracking-wide text-muted">
            Trade history
          </span>
          <div className="h-px flex-1 bg-navy-border" />
        </div>
        <Skeleton height="300px" rounded="lg" />
        <TradeForm
          isOpen={formOpen}
          onClose={() => setFormOpen(false)}
          initialTrade={editingTrade}
        onSubmit={editingTrade ? (data) => updateTrade(editingTrade.id, data) : addTrade}
          defaultTicker={activeTicker}
        />
      </div>
    )
  }

  return (
    <div className="relative overflow-hidden p-8">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="ambient-orb absolute -left-8 top-8 h-44 w-44 rounded-full bg-amber-300/10" />
        <div
          className="ambient-orb absolute right-10 bottom-8 h-48 w-48 rounded-full bg-teal/15"
          style={{ animationDelay: '1.3s' }}
        />
      </div>
      <SuccessBurst show={burst} x="74%" y="9%" />
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-white">📓 Trade journal</h1>
        <div className="flex items-center gap-2">
          <ExportButton />
          <button
            type="button"
            onClick={() => { setEditingTrade(null); setFormOpen(true) }}
            className="rounded-lg bg-teal px-5 py-2.5 text-sm font-semibold text-navy transition hover:bg-teal-light"
          >
            Log trade
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-6 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      <StatsBar stats={stats} loading={loading} />
      <div className="mb-8">
        <h2 className="mb-3 text-lg font-semibold text-white">📈 Position value (trade dates)</h2>
        <PortfolioChart refreshKey={lastPortfolioAt} />
      </div>

      <PortfolioSummary
        portfolio={portfolio}
        onRefresh={refreshPortfolio}
        refreshing={refreshingPortfolio}
        lastUpdatedAt={lastPortfolioAt}
        loading={loading}
        onViewChart={(ticker) => {
          setActiveTicker(ticker)
          setHasSelectedStock(true)
        }}
      />

      <div className="my-8 flex items-center gap-4">
        <div className="h-px flex-1 bg-navy-border" />
        <span className="text-sm font-medium uppercase tracking-wide text-muted">
          Trade history
        </span>
        <div className="h-px flex-1 bg-navy-border" />
      </div>

      <TradesTable
        trades={trades}
        onDelete={deleteTrade}
        onEdit={(trade) => { setEditingTrade(trade); setFormOpen(true) }}
        loading={loading}
        onEmptyLogTrade={() => { setEditingTrade(null); setFormOpen(true) }}
      />

      <TradeForm
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        initialTrade={editingTrade}
        onSubmit={editingTrade ? (data) => updateTrade(editingTrade.id, data) : addTrade}
        onSuccess={() => {
          setBurst(true)
          window.setTimeout(() => setBurst(false), 650)
        }}
        defaultTicker={activeTicker}
      />
    </div>
  )
}
