import axios from '../api/client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ClipboardDocumentIcon } from '@heroicons/react/24/outline'
import { StarIcon as StarIconSolid } from '@heroicons/react/24/solid'
import { StarIcon as StarIconOutline } from '@heroicons/react/24/outline'
import { CandlestickChart } from '../components/charts/CandlestickChart'
import { MACDPanel } from '../components/charts/MACDPanel'
import { RSIPanel } from '../components/charts/RSIPanel'
import TradeForm from '../components/journal/TradeForm'
import { PredictionBadge } from '../components/prediction/PredictionBadge'
import { SentimentPanel } from '../components/sentiment/SentimentPanel'
import Skeleton from '../components/ui/Skeleton'
import SkeletonCard from '../components/ui/SkeletonCard'
import SuccessBurst from '../components/ui/SuccessBurst'
import { useAddTrade } from '../hooks/useAddTrade'
import { useResolvedTicker } from '../hooks/useResolvedTicker'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { useStockData } from '../hooks/useStockData'
import { useSettingsStore } from '../store/useSettingsStore'
import { useStockStore } from '../store/useStockStore'
import { toastActions } from '../store/useToastStore'
import { copyTextToClipboard } from '../utils/clipboard'

const TIMEFRAMES = [
  { id: '1D', label: '1D', period: '1d', interval: '5m', indicatorPeriod: '5d' },
  { id: '1W', label: '1W', period: '5d', interval: '30m', indicatorPeriod: '1mo' },
  { id: '1M', label: '1M', period: '1mo', interval: '1d', indicatorPeriod: '3mo' },
  { id: '3M', label: '3M', period: '3mo', interval: '1d', indicatorPeriod: '6mo' },
  { id: '1Y', label: '1Y', period: '1y', interval: '1wk', indicatorPeriod: '1y' },
  { id: '5Y', label: '5Y', period: '5y', interval: '1wk', indicatorPeriod: '5y' },
]

function historyToChartData(history) {
  if (!Array.isArray(history)) return []
  return history
    .filter(
      (c) =>
        c.open != null &&
        c.high != null &&
        c.low != null &&
        c.close != null &&
        c.timestamp != null,
    )
    .map((c) => ({
      time: Math.floor(Number(c.timestamp) / 1000),
      open: Number(c.open),
      high: Number(c.high),
      low: Number(c.low),
      close: Number(c.close),
      volume: c.volume != null ? Number(c.volume) : 0,
    }))
}

function buildIndicatorRows(indicators, history) {
  if (!indicators?.timestamps?.length) {
    return { rsiData: [], macdData: [] }
  }
  const ts = indicators.timestamps
  const rsi = indicators.series?.rsi ?? []
  const macd = indicators.series?.macd ?? []
  const signal = indicators.series?.macd_signal ?? []
  const histogram = indicators.series?.macd_histogram ?? []

  const rsiData = []
  const macdData = []
  const first = history?.[0]?.timestamp
  const last = history?.at(-1)?.timestamp
  for (let i = 0; i < ts.length; i++) {
    if (first != null && Math.floor(ts[i]/86400000) < Math.floor(first/86400000)) continue
    if (last != null && Math.floor(ts[i]/86400000) > Math.floor(last/86400000)) continue
    const r = rsi[i]
    rsiData.push({
      idx: ts[i],
      rsi: r == null || Number.isNaN(Number(r)) ? null : Number(r),
    })
    const h = histogram[i]
    macdData.push({
      idx: ts[i],
      macd: macd[i] == null || Number.isNaN(Number(macd[i])) ? null : Number(macd[i]),
      signal: signal[i] == null || Number.isNaN(Number(signal[i])) ? null : Number(signal[i]),
      histogram: h == null || Number.isNaN(Number(h)) ? null : Number(h),
    })
  }
  return { rsiData, macdData }
}

function formatVol(n) {
  if (n == null || Number.isNaN(Number(n))) return '—'
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(Number(n))
}

export default function ChartPage() {
  const runtime = useRuntimeConfig()
  const chartType = useSettingsStore((s) => s.chartType)
  const ticker = useResolvedTicker()
  const setQuoteData = useStockStore((s) => s.setQuoteData)
  const setHistoryData = useStockStore((s) => s.setHistoryData)
  const setIndicatorData = useStockStore((s) => s.setIndicatorData)
  const toast = toastActions
  const addTrade = useAddTrade()

  const [tf, setTf] = useState('3M')
  const [journalFormOpen, setJournalFormOpen] = useState(false)
  const prevTickerRef = useRef(null)
  const cfg = useMemo(
    () => TIMEFRAMES.find((t) => t.id === tf) ?? TIMEFRAMES[3],
    [tf],
  )

  const { quote, history, indicators, loading, error, refetch } = useStockData(
    ticker,
    {
      historyPeriod: cfg.period,
      historyInterval: runtime?.demo ? '1d' : cfg.interval,
      indicatorPeriod: cfg.indicatorPeriod,
    },
  )

  const [inWatchlist, setInWatchlist] = useState(false)
  const [watchlistBusy, setWatchlistBusy] = useState(false)
  const [burst, setBurst] = useState(false)

  const [companyInfoOpen, setCompanyInfoOpen] = useState(false)
  const [companyInfo, setCompanyInfo] = useState(null)
  const [companyInfoLoading, setCompanyInfoLoading] = useState(false)
  const infoWrapRef = useRef(null)

  useEffect(() => {
    document.title = `${ticker} · StockSense AI`
    return () => {
      document.title = 'StockSense AI'
    }
  }, [ticker])

  useEffect(() => {
    if (prevTickerRef.current === null) {
      prevTickerRef.current = ticker
      return
    }
    if (prevTickerRef.current !== ticker) {
      prevTickerRef.current = ticker
      window.scrollTo({ top: 0, behavior: 'smooth' })
      setTf('3M')
      setCompanyInfoOpen(false)
      setCompanyInfo(null)
    }
  }, [ticker])

  useEffect(() => {
    useStockStore.getState().registerChartRefetch(refetch)
    return () => useStockStore.getState().registerChartRefetch(null)
  }, [refetch])

  useEffect(() => {
    const fn = (idx) => {
      if (idx >= 0 && idx < TIMEFRAMES.length) setTf(TIMEFRAMES[idx].id)
    }
    useStockStore.getState().registerChartTimeframeByIndex(fn)
    return () => useStockStore.getState().registerChartTimeframeByIndex(null)
  }, [])

  useEffect(() => {
    let cancelled = false
    axios
      .get('/api/journal/watchlist')
      .then((res) => {
        if (cancelled) return
        const wl = Array.isArray(res.data) ? res.data : []
        setInWatchlist(wl.includes(ticker))
      })
      .catch(() => {
        if (!cancelled) setInWatchlist(false)
      })
    return () => {
      cancelled = true
    }
  }, [ticker])

  useEffect(() => {
    if (!companyInfoOpen) return undefined
    const onDown = (e) => {
      if (infoWrapRef.current && !infoWrapRef.current.contains(e.target)) {
        setCompanyInfoOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [companyInfoOpen])

  useEffect(() => {
    if (quote) setQuoteData(quote)
  }, [quote, setQuoteData])

  useEffect(() => {
    setHistoryData(history)
  }, [history, setHistoryData])

  useEffect(() => {
    setIndicatorData(indicators)
  }, [indicators, setIndicatorData])

  const openCompanyInfo = useCallback(() => {
    setCompanyInfoOpen(true)
    setCompanyInfoLoading(true)
    setCompanyInfo(null)
    axios
      .get(`/api/stocks/info/${encodeURIComponent(ticker)}`)
      .then((res) => setCompanyInfo(res.data))
      .catch(() => setCompanyInfo(null))
      .finally(() => setCompanyInfoLoading(false))
  }, [ticker])

  const toggleWatchlist = useCallback(async () => {
    if (watchlistBusy) return
    const sym = String(ticker || '')
      .trim()
      .toUpperCase()
    if (!sym) return
    setWatchlistBusy(true)
    try {
      if (inWatchlist) {
        const { data } = await axios.delete(`/api/journal/watchlist/${encodeURIComponent(sym)}`)
        if (data?.success === false) {
          toast.error(data?.message || 'Could not remove from watchlist')
        } else {
          setInWatchlist(false)
          toast.info('Removed from watchlist')
        }
      } else {
        const { data } = await axios.post(`/api/journal/watchlist/${encodeURIComponent(sym)}`)
        if (data?.success) {
          setInWatchlist(true)
          toast.success('Added to watchlist!')
          setBurst(true)
          window.setTimeout(() => setBurst(false), 650)
        } else {
          const msg = data?.message || 'Could not add'
          if (/already in watchlist/i.test(msg)) toast.warning('Already in watchlist')
          else toast.error(msg)
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Request failed'
      toast.error(msg)
    } finally {
      setWatchlistBusy(false)
    }
  }, [ticker, inWatchlist, toast, watchlistBusy])

  const copyPrice = useCallback(async () => {
    if (quote?.current_price == null || Number.isNaN(Number(quote.current_price))) {
      toast.warning('No price to copy')
      return
    }
    const price = Number(quote.current_price).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
    const text = `${ticker}: $${price}`
    const ok = await copyTextToClipboard(text)
    if (ok) toast.success('Copied to clipboard!')
    else toast.error('Could not copy')
  }, [ticker, quote?.current_price, toast])

  const chartData = useMemo(() => historyToChartData(history), [history])
  const { rsiData, macdData } = useMemo(
    () => buildIndicatorRows(indicators, history),
    [indicators, history],
  )

  const changeUsd =
    quote?.current_price != null && quote?.previous_close != null
      ? Number(quote.current_price) - Number(quote.previous_close)
      : null
  const pct = quote?.percent_change != null ? Number(quote.percent_change) : null
  const up = changeUsd != null && changeUsd > 0
  const down = changeUsd != null && changeUsd < 0
  const flat = changeUsd != null && changeUsd === 0

  return (
    <div className="relative min-h-full overflow-hidden bg-navy p-6">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="ambient-orb absolute -left-10 top-20 h-56 w-56 rounded-full bg-teal/20" />
        <div
          className="ambient-orb absolute right-16 top-24 h-44 w-44 rounded-full bg-purple-400/20"
          style={{ animationDelay: '1.4s' }}
        />
      </div>
      <p className="text-xs text-muted">USD · chart split/dividend adjusted; quote is unadjusted completed close. Session-date axis in UTC. As of {quote?.as_of ?? 'unavailable'}. {quote?.stale ? 'Stale data.' : ''}</p>
      <SuccessBurst show={burst} x="22%" y="16%" />
      {quote?.data_warning && <p role="status" className="mx-auto max-w-6xl rounded-lg border border-amber-300/20 bg-amber-200/[.04] p-4 text-xs leading-relaxed text-amber-100">{quote.data_warning} As of {quote.as_of}.</p>}
      {loading && (
        <div className="mx-auto max-w-6xl space-y-4">
          <SkeletonCard type="stock-header" />
          <SkeletonCard type="chart" />
          <Skeleton height="120px" />
          <Skeleton height="120px" />
          <Skeleton height="120px" />
        </div>
      )}

      {!loading && error && (
        <div className="mx-auto max-w-6xl rounded-lg border border-danger/40 bg-navy-card p-6 text-center">
          <p className="text-danger">
            Failed to load data for {ticker}
            {error && error !== 'No ticker' ? `: ${error}` : ''}
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-4 rounded-md bg-teal px-4 py-2 text-sm font-medium text-navy hover:bg-teal-light"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && (
        <div className="mx-auto max-w-6xl space-y-4">
          <header className="glass-card interactive-card flex flex-wrap items-stretch gap-4 rounded-xl border border-navy-border p-4">
            <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="font-mono text-3xl font-bold text-white">{ticker}</div>
                    <button
                      type="button"
                      title={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                      disabled={watchlistBusy}
                      onClick={() => toggleWatchlist()}
                      className="rounded-md p-1.5 text-yellow-400 transition hover:bg-navy-card disabled:opacity-40"
                      aria-label={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                    >
                      {inWatchlist ? (
                        <StarIconSolid className="h-6 w-6" aria-hidden />
                      ) : (
                        <StarIconOutline className="h-6 w-6" aria-hidden />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setJournalFormOpen(true)}
                      className="interactive-button rounded-md border border-teal px-2.5 py-1.5 text-xs font-medium text-teal transition hover:bg-teal/10"
                    >
                      + Log Trade
                    </button>
                  </div>
                  <div ref={infoWrapRef} className="relative mt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (companyInfoOpen) {
                          setCompanyInfoOpen(false)
                        } else {
                          openCompanyInfo()
                        }
                      }}
                      className="text-left text-sm text-muted underline-offset-2 hover:text-white hover:underline"
                    >
                      {quote?.company_name || '—'}
                    </button>
                    {companyInfoOpen ? (
                      <div
                        role="tooltip"
                        className="absolute left-0 top-full z-50 mt-2 w-72 rounded-lg border border-[#21262D] bg-[#161B22] p-3 text-sm shadow-xl"
                      >
                        {companyInfoLoading ? (
                          <div className="space-y-2">
                            <Skeleton height="14px" rounded="md" />
                            <Skeleton height="14px" rounded="md" />
                            <Skeleton height="14px" rounded="md" />
                          </div>
                        ) : (
                          <dl className="space-y-2 text-white">
                            <div className="flex justify-between gap-2">
                              <dt className="text-muted">Sector</dt>
                              <dd className="text-right font-medium">
                                {companyInfo?.sector || '—'}
                              </dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-muted">Industry</dt>
                              <dd className="text-right font-medium">
                                {companyInfo?.industry || '—'}
                              </dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-muted">Country</dt>
                              <dd className="text-right font-medium">
                                {companyInfo?.country || '—'}
                              </dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-muted">Exchange</dt>
                              <dd className="text-right font-medium">
                                {companyInfo?.exchange || '—'}
                              </dd>
                            </div>
                          </dl>
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-baseline gap-6">
                <div>
                  <div className="flex items-baseline gap-2">
                    <div className="font-mono text-3xl font-semibold text-teal">
                      {quote?.current_price != null
                        ? Number(quote.current_price).toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })
                        : '—'}
                    </div>
                    <button
                      type="button"
                      title="Copy price"
                      onClick={() => copyPrice()}
                      className="rounded-md p-1 text-muted transition hover:bg-navy-card hover:text-teal"
                      aria-label="Copy price to clipboard"
                    >
                      <ClipboardDocumentIcon className="h-5 w-5" />
                    </button>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-3 font-mono text-sm">
                    <span
                      className={
                        up
                          ? 'text-success'
                          : down
                            ? 'text-danger'
                            : flat
                              ? 'text-muted'
                              : 'text-muted'
                      }
                    >
                      {changeUsd != null
                        ? `${changeUsd >= 0 ? '+' : ''}${changeUsd.toFixed(2)}`
                        : '—'}
                    </span>
                    <span
                      className={
                        pct != null
                          ? pct > 0
                            ? 'text-success'
                            : pct < 0
                              ? 'text-danger'
                              : 'text-muted'
                          : 'text-muted'
                      }
                    >
                      {pct != null ? `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%` : ''}
                    </span>
                  </div>
                </div>
                <div className="text-sm text-muted">
                  <div className="text-xs uppercase tracking-wide">Volume</div>
                  <div className="font-mono text-base text-white">{formatVol(quote?.volume)}</div>
                </div>
              </div>
            </div>
            <div className="w-full shrink-0 lg:w-[280px] lg:max-w-[280px]">
              <PredictionBadge key={ticker} ticker={ticker} />
            </div>
          </header>

          <div className="flex flex-wrap gap-2">
            {TIMEFRAMES.map((t, i) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTf(t.id)}
                className={
                  tf === t.id
                    ? 'rounded-md bg-teal px-3 py-1.5 text-sm font-medium text-white'
                    : 'rounded-md bg-navy-card px-3 py-1.5 text-sm font-medium text-muted hover:text-white'
                }
              >
                <span>{t.label}</span>
                <span className="ml-1.5 inline-flex h-4 min-w-[1rem] items-center justify-center rounded border border-white/20 px-1 font-mono text-[10px] text-muted">
                  {i + 1}
                </span>
              </button>
            ))}
          </div>

          <div className="glass-card overflow-hidden rounded-lg border border-navy-border">
            <div className="h-[380px] w-full">
              <CandlestickChart data={chartData} chartType={chartType} />
            </div>
            <div className="border-t border-navy-border px-2 py-2">
              <RSIPanel data={rsiData} />
            </div>
            <div className="border-t border-navy-border px-2 py-2">
              <MACDPanel data={macdData} />
            </div>
          </div>

          <div className="mt-6">
            <SentimentPanel key={ticker} ticker={ticker} />
          </div>
        </div>
      )}

      <TradeForm
        isOpen={journalFormOpen}
        onClose={() => setJournalFormOpen(false)}
        onSubmit={addTrade}
        onSuccess={() => {
          setBurst(true)
          window.setTimeout(() => setBurst(false), 650)
        }}
        defaultTicker={ticker}
        defaultPricePerShare={
          quote?.current_price != null && !Number.isNaN(Number(quote.current_price))
            ? Number(quote.current_price)
            : undefined
        }
      />
    </div>
  )
}
