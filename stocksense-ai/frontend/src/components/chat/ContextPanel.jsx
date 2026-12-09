import { modeHeaders } from '../../api/mode'
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline'
import { useEffect, useState } from 'react'
import SkeletonCard from '../ui/SkeletonCard'

function rsiLabel(rsi) {
  if (rsi == null || Number.isNaN(Number(rsi))) return '—'
  const n = Number(rsi)
  if (n > 70) return 'Overbought'
  if (n < 30) return 'Oversold'
  return 'Neutral'
}

function fmtMoney(x) {
  if (x == null) return '—'
  const n = Number(x)
  if (Number.isNaN(n)) return '—'
  return `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
}

function fmtPct(x) {
  if (x == null) return '—'
  const n = Number(x)
  if (Number.isNaN(n)) return '—'
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`
}

/**
 * @param {{ ticker: string, modelLabel: string | null, defaultCollapsed?: boolean }} props
 */
export function ContextPanel({ ticker, modelLabel, defaultCollapsed = false }) {
  const [open, setOpen] = useState(!defaultCollapsed)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  const sym = String(ticker || 'AAPL').toUpperCase()

  useEffect(() => {
    let cancelled = false
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync loading before fetch
    setLoading(true)
    fetch(`/api/chat/context/${encodeURIComponent(sym)}`, { headers: modeHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!cancelled) setData(j)
      })
      .catch(() => {
        if (!cancelled) setData(null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [sym])

  const rsi = data?.rsi
  const rsiHot = rsi != null && (Number(rsi) > 70 || Number(rsi) < 30)
  const sent = data?.overall_label
  const score = data?.weighted_score
  const sentExtreme =
    sent &&
    (String(sent).toLowerCase() === 'bullish' ||
      String(sent).toLowerCase() === 'bearish')

  const price = data?.current_price
  const pct = data?.percent_change
  const lo = data?.fifty_two_week_low
  const hi = data?.fifty_two_week_high

  return (
    <div
      className={`relative flex h-full shrink-0 flex-col border-l border-[#21262D] bg-[#0D1117] transition-[width] duration-200 ease-out ${
        open ? 'w-60' : 'w-0 overflow-visible'
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="absolute left-0 top-24 z-10 flex h-9 w-9 -translate-x-full items-center justify-center rounded-l-md border border-r-0 border-navy-border bg-[#161B22] text-muted hover:text-teal"
        aria-expanded={open}
        title={open ? 'Collapse context' : 'Expand context'}
      >
        {open ? (
          <ChevronRightIcon className="h-5 w-5" />
        ) : (
          <ChevronLeftIcon className="h-5 w-5" />
        )}
      </button>

      {open ? (
        <div className="flex h-full min-w-[240px] flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-navy-border px-3 py-2.5">
            <span className="text-sm font-semibold text-white">🧠 AI Context</span>
          </div>

          <div className="scrollbar-none flex-1 space-y-3 overflow-y-auto p-3">
            {loading ? (
              <div className="space-y-3">
                <SkeletonCard type="stat-box" />
                <SkeletonCard type="stat-box" />
                <SkeletonCard type="stat-box" />
              </div>
            ) : null}

            {!loading ? (
              <>
            <div className="rounded-lg border border-navy-border bg-navy-card p-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                Price
              </div>
              <div
                className={`mt-1 text-lg font-semibold ${price != null ? 'text-teal' : 'text-muted'}`}
              >
                {fmtMoney(price)}
              </div>
              <div
                className={`text-xs ${pct != null ? 'text-teal' : 'text-muted'}`}
              >
                Today {fmtPct(pct)}
              </div>
              <div className="mt-2 text-[11px] text-muted">
                52w: {fmtMoney(lo)} — {fmtMoney(hi)}
              </div>
            </div>

            <div className="rounded-lg border border-navy-border bg-navy-card p-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                Technicals
              </div>
              <div className="mt-1 space-y-1 text-xs">
                <div>
                  <span className="text-muted">RSI (14): </span>
                  <span className={rsiHot ? 'font-semibold text-teal' : 'text-white'}>
                    {rsi != null ? Number(rsi).toFixed(2) : '—'}
                  </span>
                  <span className="ml-1 text-muted">({rsiLabel(rsi)})</span>
                </div>
                <div>
                  <span className="text-muted">MACD sig: </span>
                  <span className="text-white">
                    {data?.macd_signal != null
                      ? Number(data.macd_signal).toFixed(4)
                      : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-muted">Histogram: </span>
                  <span className="text-white">
                    {data?.macd_histogram != null
                      ? Number(data.macd_histogram).toFixed(4)
                      : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-muted">vs SMA20: </span>
                  <span className="text-white">{data?.price_vs_sma20 ?? '—'}</span>
                </div>
                <div>
                  <span className="text-muted">vs SMA50: </span>
                  <span className="text-white">{data?.price_vs_sma50 ?? '—'}</span>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-navy-border bg-navy-card p-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                Sentiment
              </div>
              <div className="mt-1">
                <span
                  className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
                    sentExtreme
                      ? 'bg-teal/20 text-teal'
                      : 'bg-navy-border text-muted'
                  }`}
                >
                  {sent ?? '—'}
                </span>
              </div>
              <div
                className={`mt-1 text-xs ${score != null ? 'text-teal' : 'text-muted'}`}
              >
                Score:{' '}
                {score != null ? `${Number(score) >= 0 ? '+' : ''}${Number(score).toFixed(2)}` : '—'}
              </div>
              <div className="mt-1 text-[11px] text-muted">
                Bull {data?.bullish_pct != null ? `${Number(data.bullish_pct).toFixed(0)}%` : '—'} · Bear{' '}
                {data?.bearish_pct != null ? `${Number(data.bearish_pct).toFixed(0)}%` : '—'}
              </div>
            </div>
              </>
            ) : null}
          </div>

          <div className="border-t border-navy-border p-2.5 text-[10px] leading-snug text-muted">
            <p>This context is injected into every AI message.</p>
            {modelLabel ? (
              <p className="mt-1 text-teal/80">Model: {modelLabel}</p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}
