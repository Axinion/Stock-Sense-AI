import axios from '../api/client'
import { useCallback, useEffect, useState } from 'react'

function extractErrorMessage(err) {
  if (axios.isAxiosError(err)) {
    const d = err.response?.data
    if (typeof d === 'string') return d
    if (d?.detail) {
      if (typeof d.detail === 'string') return d.detail
      if (Array.isArray(d.detail)) return d.detail.map((x) => x.msg || x).join(', ')
      if (typeof d.detail === 'object' && d.detail.error) return String(d.detail.error)
    }
    if (d?.error) return String(d.error)
    return err.message || 'Request failed'
  }
  if (err instanceof Error) return err.message
  return String(err)
}

/**
 * @param {string} ticker
 * @param {{ historyPeriod?: string, historyInterval?: string, indicatorPeriod?: string }} opts
 */
export function useStockData(ticker, opts = {}) {
  const {
    historyPeriod = '3mo',
    historyInterval = '1d',
    indicatorPeriod = '6mo',
  } = opts

  const [quote, setQuote] = useState(null)
  const [history, setHistory] = useState([])
  const [indicators, setIndicators] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [reloadToken, setReloadToken] = useState(0)

  const refetch = useCallback(() => {
    setReloadToken((t) => t + 1)
  }, [])

  useEffect(() => {
    const sym = String(ticker || '').trim().toUpperCase()
    if (!sym) {
      setQuote(null)
      setHistory([])
      setIndicators(null)
      setLoading(false)
      setError('No ticker')
      return
    }

    let cancelled = false
    const controller = new AbortController()
    setLoading(true)
    setQuote(null)
    setHistory([])
    setIndicators(null)
    setError(null)

    const run = async () => {
      try {
        const [q, h, ind] = await Promise.all([
          axios.get(`/api/stocks/quote/${encodeURIComponent(sym)}`, { signal: controller.signal }),
          axios.get(
            `/api/stocks/history/${encodeURIComponent(sym)}?period=${encodeURIComponent(historyPeriod)}&interval=${encodeURIComponent(historyInterval)}`, { signal: controller.signal },
          ),
          axios.get(
            `/api/stocks/indicators/${encodeURIComponent(sym)}?period=${encodeURIComponent(indicatorPeriod)}`, { signal: controller.signal },
          ),
        ])
        if (cancelled) return
        setQuote(q.data)
        setHistory(Array.isArray(h.data) ? h.data : [])
        setIndicators(ind.data && typeof ind.data === 'object' ? ind.data : null)
        setError(null)
      } catch (e) {
        if (cancelled) return
        setQuote(null)
        setHistory([])
        setIndicators(null)
        setError(extractErrorMessage(e))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    run()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [ticker, historyPeriod, historyInterval, indicatorPeriod, reloadToken])

  return { quote, history, indicators, loading, error, refetch }
}
