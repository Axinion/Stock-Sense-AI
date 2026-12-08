import axios from '../api/client'
import { useCallback, useEffect, useState } from 'react'
import { useSettingsStore } from '../store/useSettingsStore'
import { toastActions } from '../store/useToastStore'

function extractErrorMessage(err) {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status
    const d = err.response?.data
    let msg
    if (typeof d === 'string') msg = d
    else if (d?.message) msg = String(d.message)
    else if (d?.detail)
      msg = typeof d.detail === 'string' ? d.detail : JSON.stringify(d.detail)
    else msg = err.message || 'Request failed'
    if (status === 404 && msg === 'Not Found') {
      return 'Watchlist API not found. Restart the FastAPI backend from stocksense-ai/backend so it loads the latest routes.'
    }
    return msg
  }
  if (err instanceof Error) return err.message
  return String(err)
}

function mergeWatchlistPrices(wl, pr) {
  const list = Array.isArray(wl) ? wl : []
  const priceRows = Array.isArray(pr) ? pr : []
  const map = new Map(priceRows.map((p) => [p.ticker, p]))
  return list.map((t) => {
    const row = map.get(t)
    return (
      row || {
        ticker: t,
        price: null,
        change_pct: null,
        previous_close: null,
        direction: 'flat',
      }
    )
  })
}

export function useWatchlist() {
  const refreshIntervalSec = useSettingsStore((s) => s.refreshInterval)
  const [watchlist, setWatchlist] = useState([])
  const [prices, setPrices] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [adding, setAdding] = useState(false)
  const [lastUpdatedAt, setLastUpdatedAt] = useState(() => Date.now())
  const toast = toastActions

  const clearError = useCallback(() => setError(null), [])

  const refresh = useCallback(async () => {
    setError(null)
    try {
      const [wlRes, prRes] = await Promise.all([
        axios.get('/api/journal/watchlist'),
        axios.get('/api/journal/watchlist/prices'),
      ])
      const wl = wlRes.data
      const pr = prRes.data
      const w = Array.isArray(wl) ? wl : []
      setWatchlist(w)
      setPrices(mergeWatchlistPrices(w, pr))
      setLastUpdatedAt(Date.now())
    } catch (e) {
      const msg = extractErrorMessage(e)
      setError(msg)
      toast.error(`Network error: ${msg}`)
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    refresh()
  }, [refresh])

  useEffect(() => {
    const ms = Math.max(15, Number(refreshIntervalSec) || 60) * 1000
    const id = window.setInterval(() => {
      refresh()
    }, ms)
    return () => window.clearInterval(id)
  }, [refresh, refreshIntervalSec])

  const addTicker = useCallback(
    async (ticker) => {
      const sym = String(ticker || '').trim().toUpperCase()
      if (!sym) return { success: false, message: 'Empty ticker' }
      setAdding(true)
      setError(null)
      try {
        const { data } = await axios.post(
          `/api/journal/watchlist/${encodeURIComponent(sym)}`,
        )
        if (data?.success) {
          await refresh()
          toast.success('Added to watchlist!')
          return { success: true }
        }
        const msg = data?.message || 'Could not add ticker'
        if (/already in watchlist/i.test(msg)) {
          toast.warning('Already in watchlist')
        }
        return { success: false, message: msg }
      } catch (e) {
        const msg = extractErrorMessage(e)
        setError(msg)
        toast.error(`Network error: ${msg}`)
        return { success: false, message: msg }
      } finally {
        setAdding(false)
      }
    },
    [refresh, toast],
  )

  const removeTicker = useCallback(
    async (ticker) => {
      const sym = String(ticker || '').trim().toUpperCase()
      const prevPrices = prices
      const prevWl = watchlist
      setPrices((p) => p.filter((x) => x.ticker !== sym))
      setWatchlist((w) => w.filter((t) => t !== sym))
      try {
        const { data } = await axios.delete(
          `/api/journal/watchlist/${encodeURIComponent(sym)}`,
        )
        if (!data?.success) {
          setPrices(prevPrices)
          setWatchlist(prevWl)
          const msg = data?.message || 'Remove failed'
          setError(msg)
          toast.error(`Network error: ${msg}`)
          return
        }
        await refresh()
        toast.info('Removed from watchlist')
      } catch (e) {
        setPrices(prevPrices)
        setWatchlist(prevWl)
        const msg = extractErrorMessage(e)
        setError(msg)
        toast.error(`Network error: ${msg}`)
      }
    },
    [prices, watchlist, refresh, toast],
  )

  return {
    watchlist,
    prices,
    loading,
    error,
    adding,
    addTicker,
    removeTicker,
    refresh,
    clearError,
    lastUpdatedAt,
  }
}
