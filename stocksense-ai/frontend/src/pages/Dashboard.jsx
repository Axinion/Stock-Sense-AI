import axios from '../api/client'
import { motion } from 'framer-motion'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import EmptyState from '../components/ui/EmptyState'
import Skeleton from '../components/ui/Skeleton'
import SkeletonCard from '../components/ui/SkeletonCard'
import { useResolvedTicker } from '../hooks/useResolvedTicker'
import { useSentiment } from '../hooks/useSentiment'
import { useStockData } from '../hooks/useStockData'
import { useWatchlist } from '../hooks/useWatchlist'
import { useStockStore } from '../store/useStockStore'

const MotionSection = motion.section

const stagger = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.1 },
  },
}

const fadeUp = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35 } },
}

const INDICES = [
  { symbol: '^GSPC', name: 'S&P 500' },
  { symbol: '^IXIC', name: 'NASDAQ' },
  { symbol: '^DJI', name: 'Dow Jones' },
]

function MiniWatchlistCard({ ticker, price, change_pct, direction }) {
  const navigate = useNavigate()
  const setActiveTicker = useStockStore((s) => s.setActiveTicker)
  const setHasSelectedStock = useStockStore((s) => s.setHasSelectedStock)

  const pct =
    change_pct != null && Number.isFinite(Number(change_pct))
      ? Number(change_pct)
      : null
  const pctStr = pct == null ? '—' : `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`

  const dirCls =
    direction === 'up' ? 'text-success' : direction === 'down' ? 'text-danger' : 'text-white'

  return (
    <button
      type="button"
      onClick={() => {
        setActiveTicker(ticker)
        setHasSelectedStock(true)
        navigate('/chart')
      }}
      className="interactive-card glass-card flex h-20 w-[160px] shrink-0 flex-col justify-between rounded-lg border border-navy-border p-2 text-left"
    >
      <span className="font-mono text-sm font-bold text-white">{ticker}</span>
      <span className={`font-mono text-base font-semibold ${dirCls}`}>
        {price != null && Number.isFinite(Number(price))
          ? Number(price).toLocaleString(undefined, { maximumFractionDigits: 2 })
          : '—'}
      </span>
      <span
        className={`w-fit rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
          direction === 'up'
            ? 'bg-success/20 text-success'
            : direction === 'down'
              ? 'bg-danger/20 text-danger'
              : 'bg-navy-border text-muted'
        }`}
      >
        {pctStr}
      </span>
    </button>
  )
}

function SentimentBadge({ label }) {
  const l = String(label || 'Unavailable')
  const cls =
    l === 'Positive'
      ? 'bg-success/20 text-success'
      : l === 'Negative'
        ? 'bg-danger/20 text-danger'
        : 'bg-navy-border text-muted'
  return <span className={`rounded-full px-2 py-1 text-xs font-semibold ${cls}`}>{l}</span>
}

export default function Dashboard() {
  const navigate = useNavigate()
  const activeTicker = useResolvedTicker()
  const hasSelectedStock = useStockStore((s) => s.hasSelectedStock)

  const { quote, loading: quoteLoading } = useStockData(activeTicker, {
    historyPeriod: '3mo',
    historyInterval: '1d',
    indicatorPeriod: '6mo',
  })

  const { prices, loading: wlLoading } = useWatchlist()

  const { sentimentData, loading: sentLoading, error: sentError } = useSentiment(
    activeTicker,
    hasSelectedStock,
  )

  const [indexQuotes, setIndexQuotes] = useState([])
  const [indexLoading, setIndexLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      setIndexLoading(true)
      try {
        const results = await Promise.all(
          INDICES.map(async (idx) => {
            try {
              const { data } = await axios.get(
                `/api/stocks/quote/${encodeURIComponent(idx.symbol)}`,
              )
              return { ...idx, data }
            } catch {
              return { ...idx, data: null }
            }
          }),
        )
        if (!cancelled) setIndexQuotes(results)
      } finally {
        if (!cancelled) setIndexLoading(false)
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [])

  const newsPreview = useMemo(() => {
    const arts = sentimentData?.articles
    if (!Array.isArray(arts)) return []
    return arts.slice(0, 3)
  }, [sentimentData])

  const pill = (label, val) => (
    <div className="rounded-lg border border-navy-border bg-navy px-3 py-2 text-center">
      <div className="text-[10px] uppercase tracking-wide text-muted">{label}</div>
      <div className="font-mono text-sm text-white">{val}</div>
    </div>
  )

  return (
    <div className="relative min-h-full overflow-hidden bg-navy p-6">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="ambient-orb absolute left-8 top-16 h-52 w-52 rounded-full bg-sky-400/16" />
        <div
          className="ambient-orb absolute right-20 bottom-12 h-44 w-44 rounded-full bg-cyan-300/14"
          style={{ animationDelay: '1.6s' }}
        />
      </div>
      <motion.div
        className="relative z-10 mx-auto max-w-6xl space-y-8"
        variants={stagger}
        initial="hidden"
        animate="show"
      >
        <MotionSection variants={fadeUp}>
          {!hasSelectedStock ? (
            <div className="glass-card interactive-card rounded-xl border border-navy-border p-10 text-center">
              <h1 className="text-2xl font-semibold text-white">
                Welcome to StockSense AI 📈
              </h1>
              <p className="mx-auto mt-3 max-w-lg text-muted">
                Use the search bar above to look up a ticker, or open your watchlist to jump
                into charts and sentiment.
              </p>
            </div>
          ) : quoteLoading && !quote ? (
            <div className="glass-card rounded-xl border border-navy-border border-l-4 border-l-teal p-6">
              <SkeletonCard type="stock-header" />
              <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} height={52} rounded="lg" />
                ))}
              </div>
              <Skeleton className="mt-6" width={180} height={40} rounded="lg" />
            </div>
          ) : (
            <div className="glass-card interactive-card rounded-xl border border-navy-border border-l-4 border-l-teal p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="font-mono text-2xl font-bold text-white">{activeTicker}</div>
                  <div className="mt-1 text-sm text-muted">
                    {quote?.company_name || '—'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-3xl font-semibold text-teal">
                    {quote?.current_price != null
                      ? Number(quote.current_price).toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })
                      : '—'}
                  </div>
                  {quote?.percent_change != null ? (
                    <div
                      className={
                        Number(quote.percent_change) >= 0 ? 'text-success' : 'text-danger'
                      }
                    >
                      {Number(quote.percent_change) >= 0 ? '+' : ''}
                      {Number(quote.percent_change).toFixed(2)}%
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {pill(
                  'Day High',
                  quote?.day_high != null ? Number(quote.day_high).toFixed(2) : '—',
                )}
                {pill(
                  'Day Low',
                  quote?.day_low != null ? Number(quote.day_low).toFixed(2) : '—',
                )}
                {pill(
                  'Volume',
                  quote?.volume != null
                    ? Number(quote.volume).toLocaleString(undefined, {
                        maximumFractionDigits: 0,
                      })
                    : '—',
                )}
                {pill(
                  'P/E Ratio',
                  quote?.pe_ratio != null ? Number(quote.pe_ratio).toFixed(2) : '—',
                )}
              </div>
              <button
                type="button"
                onClick={() => navigate('/chart')}
                className="interactive-button mt-6 rounded-lg bg-teal px-4 py-2 text-sm font-medium text-navy hover:bg-teal-light"
              >
                View Full Analysis →
              </button>
            </div>
          )}
        </MotionSection>

        <MotionSection variants={fadeUp}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">⭐ Watchlist</h2>
            <Link to="/watchlist" className="text-sm text-teal hover:text-teal-light">
              Manage →
            </Link>
          </div>
          {wlLoading ? (
            <div className="scrollbar-none flex gap-3 overflow-x-auto pb-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <SkeletonCard key={i} type="watchlist-mini" />
              ))}
            </div>
          ) : prices.length === 0 ? (
            <EmptyState
              icon="⭐"
              title="Watchlist empty"
              subtitle="Add tickers from the watchlist page to track them here."
              actionLabel="Open watchlist"
              onAction={() => navigate('/watchlist')}
              className="py-6"
            />
          ) : (
            <div className="scrollbar-none flex gap-3 overflow-x-auto pb-2">
              {prices.map((p) => (
                <MiniWatchlistCard
                  key={p.ticker}
                  ticker={p.ticker}
                  price={p.price}
                  change_pct={p.change_pct}
                  direction={p.direction || 'flat'}
                />
              ))}
            </div>
          )}
        </MotionSection>

        <MotionSection variants={fadeUp}>
          <h2 className="mb-3 text-lg font-semibold text-white">Market pulse</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {indexLoading
              ? [0, 1, 2].map((i) => (
                  <div key={i} className="h-28 rounded-xl border border-navy-border bg-navy-card p-4">
                    <Skeleton width="45%" height={14} rounded="md" />
                    <Skeleton className="mt-2" width="60%" height={24} rounded="md" />
                    <Skeleton className="mt-2" width="35%" height={16} rounded="md" />
                  </div>
                ))
              : indexQuotes.map((row) => {
                  const q = row.data
                  const pct = q?.percent_change != null ? Number(q.percent_change) : null
                  const up = pct != null && pct > 0
                  const down = pct != null && pct < 0
                  return (
                    <div
                      key={row.symbol}
                      className="rounded-xl border border-navy-border bg-navy-card p-4"
                    >
                      <div className="text-sm text-muted">{row.name}</div>
                      <div className="mt-1 font-mono text-xl text-white">
                        {q?.current_price != null
                          ? Number(q.current_price).toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })
                          : '—'}
                      </div>
                      {pct != null ? (
                        <div className={up ? 'text-success' : down ? 'text-danger' : 'text-muted'}>
                          {pct >= 0 ? '+' : ''}
                          {pct.toFixed(2)}%
                        </div>
                      ) : null}
                    </div>
                  )
                })}
          </div>
        </MotionSection>

        {hasSelectedStock ? (
          <MotionSection variants={fadeUp}>
            <h2 className="mb-3 text-lg font-semibold text-white">Quick insight</h2>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-navy-border bg-navy-card p-5">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-medium text-muted">Sentiment</span>
                  <Link to="/chart" className="text-xs text-teal hover:text-teal-light">
                    Full Sentiment →
                  </Link>
                </div>
                {sentLoading ? (
                  <div className="space-y-3">
                    <Skeleton width={88} height={24} rounded="full" />
                    <Skeleton width="100%" height={20} rounded="md" />
                    <div className="flex flex-wrap gap-3">
                      <Skeleton width={72} height={14} rounded="md" />
                      <Skeleton width={72} height={14} rounded="md" />
                      <Skeleton width={72} height={14} rounded="md" />
                    </div>
                  </div>
                ) : sentError ? (
                  <p className="text-sm text-danger">{sentError}</p>
                ) : sentimentData ? (
                  <div className="space-y-3">
                    <SentimentBadge label={sentimentData.overall_label} />
                    <div className="font-mono text-sm text-white">
                      Score:{' '}
                      <span className="text-teal">
                        {sentimentData.weighted_score != null
                          ? `${Number(sentimentData.weighted_score) >= 0 ? '+' : ''}${Number(sentimentData.weighted_score).toFixed(2)}`
                          : '—'}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs">
                      <span className="text-success">
                        Bullish {(Number(sentimentData.bullish_pct) || 0).toFixed(0)}%
                      </span>
                      <span className="text-muted">
                        Neutral {(Number(sentimentData.neutral_pct) || 0).toFixed(0)}%
                      </span>
                      <span className="text-danger">
                        Bearish {(Number(sentimentData.bearish_pct) || 0).toFixed(0)}%
                      </span>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="rounded-xl border border-navy-border bg-navy-card p-5">
                <div className="mb-3 text-sm font-medium text-muted">Latest headlines</div>
                {sentLoading ? (
                  <div className="space-y-3">
                    <Skeleton width="100%" height={16} rounded="md" />
                    <Skeleton width="95%" height={16} rounded="md" />
                    <Skeleton width="88%" height={16} rounded="md" />
                  </div>
                ) : newsPreview.length === 0 ? (
                  <p className="text-sm text-muted">No headlines yet</p>
                ) : (
                  <ul className="space-y-3">
                    {newsPreview.map((a, i) => (
                      <li key={a.url || i}>
                        <a
                          href={a.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group block"
                        >
                          <span className="line-clamp-2 text-sm font-medium text-white group-hover:text-teal">
                            {a.title}
                          </span>
                          <span className="mt-1 inline-block">
                            <SentimentBadge
                              label={
                                a.sentiment?.label === 'bullish'
                                  ? 'Bullish'
                                  : a.sentiment?.label === 'bearish'
                                    ? 'Bearish'
                                    : 'Neutral'
                              }
                            />
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </MotionSection>
        ) : null}
      </motion.div>
    </div>
  )
}
