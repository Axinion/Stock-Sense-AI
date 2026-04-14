import { useCallback, useEffect, useRef, useState } from 'react'
import axios from 'axios'
import { AnimatePresence, motion as M } from 'framer-motion'
import { XMarkIcon } from '@heroicons/react/24/outline'

function formatSubmitError(err) {
  if (axios.isAxiosError(err)) {
    const d = err.response?.data
    if (typeof d?.detail === 'string') return d.detail
    if (Array.isArray(d?.detail)) {
      return d.detail.map((x) => (typeof x === 'object' && x?.msg ? x.msg : String(x))).join(', ')
    }
    if (d?.detail) return JSON.stringify(d.detail)
    if (typeof d?.error === 'string') return d.error
  }
  if (err instanceof Error) return err.message
  return 'Could not log trade'
}

const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
})

function blockInvalidNumberKeys(e) {
  if (e.key === '-' || e.key === 'e' || e.key === 'E' || e.key === '+') {
    e.preventDefault()
  }
}

export default function TradeForm({
  isOpen,
  onClose,
  onSubmit,
  onSuccess,
  defaultTicker = '',
  defaultPricePerShare,
}) {
  const [ticker, setTicker] = useState('')
  const [action, setAction] = useState('BUY')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [quantity, setQuantity] = useState('')
  const [pricePerShare, setPricePerShare] = useState('')
  const [notes, setNotes] = useState('')

  const [quote, setQuote] = useState(null)
  const [quoteLoading, setQuoteLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [fieldErrors, setFieldErrors] = useState({})
  const [futureDateWarn, setFutureDateWarn] = useState(false)

  const debounceRef = useRef(null)

  useEffect(() => {
    if (!isOpen) return
    setTicker(String(defaultTicker || '').toUpperCase().slice(0, 5))
    setAction('BUY')
    setDate(new Date().toISOString().slice(0, 10))
    setQuantity('')
    const p =
      defaultPricePerShare != null && defaultPricePerShare !== ''
        ? Number(defaultPricePerShare)
        : NaN
    if (!Number.isNaN(p) && p > 0) {
      setPricePerShare(p.toFixed(2))
    } else {
      setPricePerShare('')
    }
    setNotes('')
    setQuote(null)
    setSubmitError(null)
    setFieldErrors({})
    setFutureDateWarn(false)
  }, [isOpen, defaultTicker, defaultPricePerShare])

  useEffect(() => {
    if (!isOpen) return
    const sym = ticker.trim().toUpperCase()
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (!/^[A-Z]{1,5}$/.test(sym)) {
      setQuote(null)
      return
    }
    setQuoteLoading(true)
    debounceRef.current = window.setTimeout(async () => {
      try {
        const { data } = await axios.get(`/api/stocks/quote/${encodeURIComponent(sym)}`)
        setQuote(data)
      } catch {
        setQuote(null)
      } finally {
        setQuoteLoading(false)
      }
    }, 500)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [isOpen, ticker])

  const validate = useCallback(() => {
    const err = {}
    const sym = ticker.trim().toUpperCase()
    if (!sym) err.ticker = 'Ticker is required'
    else if (!/^[A-Z]{1,5}$/.test(sym)) err.ticker = 'Use 1–5 letters'
    const q = Number(quantity)
    if (!quantity || Number.isNaN(q) || q <= 0) err.quantity = 'Enter a quantity greater than 0'
    const p = Number(pricePerShare)
    if (!pricePerShare || Number.isNaN(p) || p <= 0) err.price = 'Enter a price greater than 0'
    if (!date) err.date = 'Date is required'
    else {
      const d = new Date(`${date}T12:00:00`)
      const today = new Date()
      today.setHours(23, 59, 59, 999)
      setFutureDateWarn(d > today)
    }
    setFieldErrors(err)
    return Object.keys(err).length === 0
  }, [ticker, quantity, pricePerShare, date])

  const total =
    Number(quantity) > 0 && Number(pricePerShare) > 0
      ? Number(quantity) * Number(pricePerShare)
      : null

  const canSubmit =
    /^[A-Z]{1,5}$/.test(ticker.trim().toUpperCase()) &&
    Number(quantity) > 0 &&
    Number(pricePerShare) > 0 &&
    Boolean(date)

  const handleUseCurrentPrice = () => {
    if (quote?.current_price != null) {
      setPricePerShare(String(Number(quote.current_price).toFixed(2)))
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitError(null)
    if (!validate()) return
    setSubmitting(true)
    try {
      await onSubmit({
        ticker: ticker.trim().toUpperCase(),
        action,
        date,
        quantity: Number(quantity),
        price_per_share: Number(pricePerShare),
        notes: notes.trim(),
      })
      onClose()
      onSuccess?.()
    } catch (err) {
      setSubmitError(formatSubmitError(err))
    } finally {
      setSubmitting(false)
    }
  }

  const pct = quote?.percent_change != null ? Number(quote.percent_change) : null
  const symDisplay = quote?.symbol || ticker.trim().toUpperCase()
  const priceDisp =
    quote?.current_price != null
      ? money.format(Number(quote.current_price))
      : null

  return (
    <AnimatePresence>
      {isOpen && (
        <M.div
          key="journal-trade-form"
          className="fixed inset-0 z-[60] flex flex-col justify-end"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <button
            type="button"
            aria-label="Close"
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onClose}
          />
          <div className="relative z-[61] flex justify-center p-4">
            <M.div
              role="dialog"
              aria-modal="true"
              className="w-full max-w-[480px] rounded-t-2xl bg-[#161B22] shadow-2xl ring-1 ring-navy-border"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 320 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-navy-border px-5 py-4">
                <h2 className="text-lg font-semibold text-white">Log trade</h2>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg p-1 text-muted hover:bg-navy-border hover:text-white"
                >
                  <XMarkIcon className="h-6 w-6" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="max-h-[min(85vh,720px)] overflow-y-auto px-5 pb-8 pt-4">
                {submitError && (
                  <div className="mb-4 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
                    {submitError}
                  </div>
                )}

                <label className="block text-xs font-medium uppercase tracking-wide text-muted">
                  Ticker
                </label>
                <input
                  type="text"
                  value={ticker}
                  onChange={(e) => setTicker(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5))}
                  placeholder="AAPL"
                  className="mt-1 w-full rounded-lg border border-navy-border bg-navy px-3 py-2 font-mono text-white placeholder:text-muted focus:border-teal focus:outline-none focus:ring-1 focus:ring-teal"
                  autoComplete="off"
                />
                {fieldErrors.ticker && (
                  <p className="mt-1 text-xs text-danger">{fieldErrors.ticker}</p>
                )}
                <div className="mt-1 min-h-[1.25rem] text-xs text-muted">
                  {quoteLoading && /^[A-Z]{1,5}$/.test(ticker.trim()) && 'Loading quote…'}
                  {!quoteLoading && quote && priceDisp && (
                    <span
                      className={
                        pct == null
                          ? 'text-muted'
                          : pct >= 0
                            ? 'text-success'
                            : 'text-danger'
                      }
                    >
                      {symDisplay} · {priceDisp}
                      {pct != null && (
                        <>
                          {' '}
                          {pct >= 0 ? '↑' : '↓'} {pct >= 0 ? '+' : ''}
                          {pct.toFixed(1)}%
                        </>
                      )}
                    </span>
                  )}
                </div>

                <div className="mt-4">
                  <span className="block text-xs font-medium uppercase tracking-wide text-muted">
                    Action
                  </span>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setAction('BUY')}
                      className={`flex-1 rounded-full border px-4 py-2 text-sm font-medium transition ${
                        action === 'BUY'
                          ? 'border-success bg-success text-navy'
                          : 'border-success/50 text-success hover:bg-success/10'
                      }`}
                    >
                      BUY
                    </button>
                    <button
                      type="button"
                      onClick={() => setAction('SELL')}
                      className={`flex-1 rounded-full border px-4 py-2 text-sm font-medium transition ${
                        action === 'SELL'
                          ? 'border-danger bg-danger text-navy'
                          : 'border-danger/50 text-danger hover:bg-danger/10'
                      }`}
                    >
                      SELL
                    </button>
                  </div>
                </div>

                <label className="mt-4 block text-xs font-medium uppercase tracking-wide text-muted">
                  Date
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-navy-border bg-[#0D1117] px-3 py-2 text-white [color-scheme:dark] focus:border-teal focus:outline-none focus:ring-1 focus:ring-teal"
                />
                {fieldErrors.date && (
                  <p className="mt-1 text-xs text-danger">{fieldErrors.date}</p>
                )}
                {futureDateWarn && (
                  <p className="mt-1 text-xs text-yellow-400/90">Date is in the future — allowed, but unusual.</p>
                )}

                <label className="mt-4 block text-xs font-medium uppercase tracking-wide text-muted">
                  Quantity
                </label>
                <input
                  type="number"
                  min="0.001"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  onKeyDown={blockInvalidNumberKeys}
                  placeholder="Number of shares"
                  className="mt-1 w-full rounded-lg border border-navy-border bg-navy px-3 py-2 font-mono text-white placeholder:text-muted focus:border-teal focus:outline-none focus:ring-1 focus:ring-teal"
                />
                {fieldErrors.quantity && (
                  <p className="mt-1 text-xs text-danger">{fieldErrors.quantity}</p>
                )}

                <label className="mt-4 block text-xs font-medium uppercase tracking-wide text-muted">
                  Price per share
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={pricePerShare}
                    onChange={(e) => setPricePerShare(e.target.value)}
                    onKeyDown={blockInvalidNumberKeys}
                    placeholder="Price per share"
                    className="min-w-0 flex-1 rounded-lg border border-navy-border bg-navy px-3 py-2 font-mono text-white placeholder:text-muted focus:border-teal focus:outline-none focus:ring-1 focus:ring-teal"
                  />
                  <button
                    type="button"
                    onClick={handleUseCurrentPrice}
                    disabled={quote?.current_price == null}
                    className="shrink-0 rounded-lg border border-teal/50 px-3 py-2 text-xs text-teal hover:bg-teal/10 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Use current price
                  </button>
                </div>
                {fieldErrors.price && (
                  <p className="mt-1 text-xs text-danger">{fieldErrors.price}</p>
                )}

                <div className="mt-4 rounded-lg border border-navy-border bg-navy/80 px-3 py-3">
                  <div
                    className={`text-sm font-semibold ${
                      action === 'BUY' ? 'text-success' : 'text-danger'
                    }`}
                  >
                    Total:{' '}
                    {total != null && !Number.isNaN(total)
                      ? money.format(total)
                      : '—'}
                  </div>
                </div>

                <label className="mt-4 block text-xs font-medium uppercase tracking-wide text-muted">
                  Notes (optional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Trade notes, strategy…"
                  className="mt-1 w-full resize-none rounded-lg border border-navy-border bg-navy px-3 py-2 text-sm text-white placeholder:text-muted focus:border-teal focus:outline-none focus:ring-1 focus:ring-teal"
                />

                <button
                  type="submit"
                  disabled={!canSubmit || submitting}
                  className="interactive-button mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-teal py-3 text-sm font-semibold text-navy transition hover:bg-teal-light disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting && (
                    <span className="loading-dots text-navy">
                      <span />
                      <span />
                      <span />
                    </span>
                  )}
                  {action === 'BUY' ? 'Log BUY Trade' : 'Log SELL Trade'}
                </button>
              </form>
            </M.div>
          </div>
        </M.div>
      )}
    </AnimatePresence>
  )
}
