import axios from '../api/client'
import { useCallback, useEffect, useState } from 'react'
import { useSettingsStore } from '../store/useSettingsStore'

function extractErrorMessage(err) {
  if (axios.isAxiosError(err)) {
    const d = err.response?.data
    if (typeof d === 'string') return d
    if (d?.error) return String(d.error)
    if (d?.detail) {
      if (typeof d.detail === 'string') return d.detail
      if (typeof d.detail === 'object' && d.detail.error) return String(d.detail.error)
    }
    return err.message || 'Request failed'
  }
  if (err instanceof Error) return err.message
  return String(err)
}

/**
 * @param {string} ticker
 * @param {boolean} [enabled=true]
 */
export function useSentiment(ticker, enabled = true) {
  const newsCount = useSettingsStore((s) => s.newsCount)
  const [sentimentData, setSentimentData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [reloadToken, setReloadToken] = useState(0)

  const refetch = useCallback(() => {
    setReloadToken((t) => t + 1)
  }, [])

  useEffect(() => {
    if (!enabled) {
      setSentimentData(null)
      setLoading(false)
      setError(null)
      return
    }

    const sym = String(ticker || '').trim().toUpperCase()
    if (!sym) {
      setSentimentData(null)
      setLoading(false)
      setError(null)
      return
    }

    let cancelled = false
    const controller = new AbortController()
    setLoading(true)
    setError(null)

    const run = async () => {
      try {
        const { data } = await axios.get(
          `/api/sentiment/aggregate/${encodeURIComponent(sym)}?count=${newsCount}`, { signal: controller.signal },
        )
        if (cancelled) return
        setSentimentData(data)
        setError(null)
      } catch (e) {
        if (cancelled) return
        setSentimentData(null)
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
  }, [ticker, reloadToken, enabled, newsCount])

  return { sentimentData, loading, error, refetch }
}
