import axios from '../api/client'
import { useCallback, useEffect, useState } from 'react'
import { toastActions } from '../store/useToastStore'

function extractErrorMessage(err) {
  if (axios.isAxiosError(err)) {
    const d = err.response?.data
    let msg
    if (typeof d === 'string') msg = d
    else if (d?.message) msg = String(d.message)
    else if (d?.detail)
      msg = typeof d.detail === 'string' ? d.detail : JSON.stringify(d.detail)
    else if (d?.error) msg = String(d.error)
    else msg = err.message || 'Request failed'
    return msg
  }
  if (err instanceof Error) return err.message
  return String(err)
}

/** Journal: trades list, portfolio FIFO P&L, aggregate stats. */
export function useJournal() {
  const [trades, setTrades] = useState([])
  const [portfolio, setPortfolio] = useState(null)
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshingPortfolio, setRefreshingPortfolio] = useState(false)
  const [error, setError] = useState(null)
  const [lastPortfolioAt, setLastPortfolioAt] = useState(null)
  const toast = toastActions

  const fetchTrades = useCallback(async () => {
    const { data } = await axios.get('/api/journal/trades', {
      params: { limit: 500, offset: 0 },
    })
    setTrades(Array.isArray(data.trades) ? data.trades : [])
  }, [])

  const fetchPortfolio = useCallback(async () => {
    const { data } = await axios.get('/api/journal/portfolio')
    setPortfolio(data)
    setLastPortfolioAt(Date.now())
  }, [])

  const fetchStats = useCallback(async () => {
    const { data } = await axios.get('/api/journal/stats')
    setStats(data)
  }, [])

  const loadAll = useCallback(async () => {
    setError(null)
    setLoading(true)
    try {
      await Promise.all([fetchTrades(), fetchPortfolio(), fetchStats()])
    } catch (e) {
      const msg = extractErrorMessage(e)
      setError(msg)
      toast.error(`Network error: ${msg}`)
    } finally {
      setLoading(false)
    }
  }, [fetchTrades, fetchPortfolio, fetchStats, toast])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const addTrade = useCallback(
    async (tradeData) => {
      setError(null)
      await axios.post('/api/journal/trades', tradeData)
      await Promise.all([fetchTrades(), fetchPortfolio(), fetchStats()])
      toast.success('✅ Trade logged!')
    },
    [fetchTrades, fetchPortfolio, fetchStats, toast],
  )

  const updateTrade = useCallback(async (id, tradeData) => {
    setError(null)
    await axios.put(`/api/journal/trades/${id}`, tradeData)
    await Promise.all([fetchTrades(), fetchPortfolio(), fetchStats()])
    toast.success('Trade updated')
  }, [fetchTrades, fetchPortfolio, fetchStats, toast])

  const deleteTrade = useCallback(async (id) => {
    let before = []
    setTrades((t) => {
      before = t
      return t.filter((x) => Number(x.id) !== Number(id))
    })
    setError(null)
    try {
      await axios.delete(`/api/journal/trades/${id}`)
      await Promise.all([fetchPortfolio(), fetchStats()])
      toast.success('Trade deleted')
    } catch (e) {
      setTrades(before)
      const msg = extractErrorMessage(e)
      setError(msg)
      toast.error('Failed to delete trade')
      toast.error(`Network error: ${msg}`)
      throw e
    }
  }, [fetchPortfolio, fetchStats, toast])

  const refreshPortfolio = useCallback(async () => {
    setRefreshingPortfolio(true)
    setError(null)
    try {
      await fetchPortfolio()
    } catch (e) {
      const msg = extractErrorMessage(e)
      setError(msg)
      toast.error(`Network error: ${msg}`)
    } finally {
      setRefreshingPortfolio(false)
    }
  }, [fetchPortfolio, toast])

  return {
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
  }
}
