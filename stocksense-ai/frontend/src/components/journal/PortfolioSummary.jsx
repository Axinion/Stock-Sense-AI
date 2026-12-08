import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion as M } from 'framer-motion'
import { ArrowPathIcon } from '@heroicons/react/24/outline'
import Skeleton from '../ui/Skeleton'
import SkeletonCard from '../ui/SkeletonCard'

const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const POS = '#48BB78'
const NEG = '#FC8181'
const ZERO = '#8B949E'

function colorForPnL(n) {
  if (n > 0) return POS
  if (n < 0) return NEG
  return ZERO
}

function formatSignedMoney(n) {
  if (n == null) return 'Unavailable'
  const v = Number(n) || 0
  const s = v >= 0 ? '+' : ''
  return `${s}${money.format(v)}`
}

function formatRelative(ms) {
  if (ms == null) return '—'
  const s = Math.floor((Date.now() - ms) / 1000)
  if (s < 10) return 'just now'
  if (s < 60) return `${s}s ago`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min${m === 1 ? '' : 's'} ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`
  const d = Math.floor(h / 24)
  return `${d} day${d === 1 ? '' : 's'} ago`
}

export default function PortfolioSummary({
  portfolio,
  onRefresh,
  refreshing,
  lastUpdatedAt,
  onViewChart,
  loading,
}) {
  const [tab, setTab] = useState('open')

  const summary = portfolio?.summary

  const positions = useMemo(() => portfolio?.positions ?? [], [portfolio])

  const { openList, closedList } = useMemo(() => {
    const open = positions.filter((p) => p.status === 'open' && Number(p.net_quantity) > 0)
    const closed = positions.filter((p) => p.status === 'closed' || Number(p.net_quantity) <= 0)
    return { openList: open, closedList: closed }
  }, [positions])

  const bestBadge = useMemo(() => {
    if (!summary?.best_performer) return null
    const row = positions.find((p) => p.ticker === summary.best_performer)
    const pct = row?.unrealized_pnl_pct
    const p = pct != null ? Number(pct).toFixed(1) : '—'
    return `🏆 Best: ${summary.best_performer} ${p !== '—' ? `${Number(pct) >= 0 ? '+' : ''}${p}%` : ''}`
  }, [summary, positions])

  const worstBadge = useMemo(() => {
    if (!summary?.worst_performer) return null
    const row = positions.find((p) => p.ticker === summary.worst_performer)
    const pct = row?.unrealized_pnl_pct
    const p = pct != null ? Number(pct).toFixed(1) : '—'
    return `📉 Worst: ${summary.worst_performer} ${p !== '—' ? `${Number(pct) >= 0 ? '+' : ''}${p}%` : ''}`
  }, [summary, positions])

  const invested = summary?.total_invested != null ? Number(summary.total_invested) : 0
  const curVal = summary?.total_current_value != null ? Number(summary.total_current_value) : null
  const valueColor = curVal > invested ? POS : curVal < invested ? NEG : ZERO

  const list = tab === 'open' ? openList : closedList

  if (loading && !portfolio) {
    return (
      <div className="mb-8 space-y-4">
        <div
          className="relative overflow-hidden rounded-xl border border-navy-border p-6"
          style={{
            background: 'linear-gradient(135deg, #161B22 0%, #0F1923 100%)',
          }}
        >
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i}>
                <Skeleton width={96} height={12} rounded="md" />
                <Skeleton className="mt-2" width={120} height={24} rounded="md" />
              </div>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <SkeletonCard key={i} type="position-card" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="mb-8">
      <div
        className="relative overflow-hidden rounded-xl border border-navy-border p-6"
        style={{
          background: 'linear-gradient(135deg, #161B22 0%, #0F1923 100%)',
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="grid flex-1 grid-cols-2 gap-4 lg:grid-cols-4">
            <div>
              <div className="text-xs text-muted">💰 Total invested</div>
              <div className="mt-1 text-lg font-semibold text-white">
                {money.format(invested)}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted">📈 Current value</div>
              <div className="mt-1 text-lg font-semibold" style={{ color: valueColor }}>
                {curVal == null ? 'Unavailable' : money.format(curVal)}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted">✨ Unrealized P&amp;L</div>
              <div
                className="mt-1 text-lg font-semibold"
                style={{
                  color: colorForPnL(summary?.total_unrealized_pnl ?? 0),
                }}
              >
                {formatSignedMoney(summary?.total_unrealized_pnl)} (
                {(summary?.overall_return_pct != null
                  ? Number(summary.overall_return_pct).toFixed(1)
                  : '—')}
                %)
              </div>
            </div>
            <div>
              <div className="text-xs text-muted">💵 Realized P&amp;L</div>
              <div
                className="mt-1 text-lg font-semibold"
                style={{ color: colorForPnL(summary?.total_realized_pnl ?? 0) }}
              >
                {formatSignedMoney(summary?.total_realized_pnl ?? 0)}
              </div>
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-navy-border bg-navy/80 text-teal hover:bg-navy-border disabled:opacity-50"
              title="Refresh prices"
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
            <span className="text-xs text-muted">
              Last updated: {formatRelative(lastUpdatedAt)}
            </span>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {bestBadge && (
            <span className="rounded-full border border-success/30 bg-success/10 px-3 py-1 text-xs text-success">
              {bestBadge}
            </span>
          )}
          {worstBadge && (
            <span className="rounded-full border border-danger/30 bg-danger/10 px-3 py-1 text-xs text-danger">
              {worstBadge}
            </span>
          )}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-white">
          {tab === 'open' ? 'Open positions' : 'Closed positions'}
        </h3>
        <div className="flex rounded-full border border-navy-border bg-navy-card p-0.5 text-sm">
          <button
            type="button"
            onClick={() => setTab('open')}
            className={`rounded-full px-4 py-1.5 ${
              tab === 'open' ? 'bg-teal/20 text-teal' : 'text-muted hover:text-white'
            }`}
          >
            Open positions
          </button>
          <button
            type="button"
            onClick={() => setTab('closed')}
            className={`rounded-full px-4 py-1.5 ${
              tab === 'closed' ? 'bg-teal/20 text-teal' : 'text-muted hover:text-white'
            }`}
          >
            Closed positions
          </button>
        </div>
      </div>

      {list.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-navy-border bg-navy/40 px-4 py-8 text-center text-muted">
          {tab === 'open'
            ? 'No open positions. Log a BUY trade to start tracking.'
            : 'No closed positions yet.'}
        </p>
      ) : (
        <M.div
          className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
          initial="hidden"
          animate="show"
          variants={{
            hidden: {},
            show: {
              transition: { staggerChildren: 0.05 },
            },
          }}
        >
          {list.map((p, idx) => (
            <M.div
              key={`${p.ticker}-${tab}-${idx}`}
              variants={{
                hidden: { opacity: 0, y: 12 },
                show: { opacity: 1, y: 0 },
              }}
              className="flex flex-col rounded-xl border border-navy-border bg-navy-card p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono text-xl font-bold text-white">{p.ticker}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    p.status === 'open'
                      ? 'bg-teal/15 text-teal'
                      : 'bg-muted/20 text-muted'
                  }`}
                >
                  {p.status}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div>
                  <div className="text-muted">Shares</div>
                  <div className="font-mono text-white">
                    {Number(p.net_quantity).toLocaleString('en-US', {
                      maximumFractionDigits: 4,
                    })}
                  </div>
                </div>
                <div>
                  <div className="text-muted">Avg cost</div>
                  <div className="font-mono text-white">
                    {money.format(Number(p.avg_cost_basis) || 0)}
                  </div>
                </div>
                <div>
                  <div className="text-muted">Last price</div>
                  <div className="font-mono text-white">
                    {p.current_price != null ? money.format(Number(p.current_price)) : '—'}
                  </div>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <div className="text-muted">Invested</div>
                  <div className="font-mono text-white">
                    {money.format(Number(p.total_invested) || 0)}
                  </div>
                </div>
                <div>
                  <div className="text-muted">Value</div>
                  <div className="font-mono text-white">
                    {p.current_value != null
                      ? money.format(Number(p.current_value))
                      : '—'}
                  </div>
                </div>
              </div>
              <div className="mt-4">
                <div
                  className="text-2xl font-bold"
                  style={{ color: colorForPnL(p.unrealized_pnl ?? 0) }}
                >
                  {formatSignedMoney(p.unrealized_pnl)}
                  <span className="ml-2 text-base font-normal text-muted">
                    (
                    {p.unrealized_pnl_pct != null
                      ? `${Number(p.unrealized_pnl_pct) >= 0 ? '+' : ''}${Number(p.unrealized_pnl_pct).toFixed(2)}%`
                      : '—'}
                    )
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-navy">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.min(Math.abs(Number(p.unrealized_pnl_pct) || 0), 100)}%`,
                      backgroundColor:
                        Number(p.unrealized_pnl_pct) > 0
                          ? POS
                          : Number(p.unrealized_pnl_pct) < 0
                            ? NEG
                            : ZERO,
                    }}
                  />
                </div>
              </div>
              <div className="mt-4 border-t border-navy-border pt-3">
                <Link
                  to="/chart"
                  onClick={() => onViewChart?.(p.ticker)}
                  className="text-sm text-teal hover:text-teal-light"
                >
                  View chart →
                </Link>
              </div>
            </M.div>
          ))}
        </M.div>
      )}
    </div>
  )
}
