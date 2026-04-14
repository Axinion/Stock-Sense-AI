import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSettingsStore } from '../store/useSettingsStore'

export function usePrediction(ticker) {
  const defaultTicker = useSettingsStore((s) => s.defaultTicker)
  const sym = useMemo(() => {
    const t = String(ticker || '')
      .trim()
      .toUpperCase()
    if (t) return t
    return String(defaultTicker || 'AAPL')
      .trim()
      .toUpperCase() || 'AAPL'
  }, [ticker, defaultTicker])

  const [prediction, setPrediction] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [notTrained, setNotTrained] = useState(false)
  const [trainingStatus, setTrainingStatus] = useState('idle')
  const pollRef = useRef(null)

  const clearPoll = useCallback(() => {
    if (pollRef.current != null) {
      window.clearInterval(pollRef.current)
      pollRef.current = null
    }
  }, [])

  const fetchPrediction = useCallback(async () => {
    setLoading(true)
    setError(null)
    setNotTrained(false)
    try {
      const r = await fetch(`/api/predict/${encodeURIComponent(sym)}`)
      const data = await r.json().catch(() => ({}))
      if (
        r.status === 404 &&
        (data.trained === false || typeof data.error === 'string')
      ) {
        setNotTrained(true)
        setPrediction(null)
        return
      }
      if (!r.ok) {
        const d = data.detail
        const detailStr =
          typeof d === 'string'
            ? d
            : Array.isArray(d)
              ? d.map((x) => (typeof x === 'object' ? x.msg : x)).join('; ')
              : typeof d === 'object' && d != null
                ? JSON.stringify(d)
                : ''
        throw new Error(detailStr || data.error || `HTTP ${r.status}`)
      }
      setPrediction(data)
      setNotTrained(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Prediction failed')
      setPrediction(null)
    } finally {
      setLoading(false)
    }
  }, [sym])

  useEffect(() => {
    clearPoll()
    setTrainingStatus('idle')
    setPrediction(null)
    setError(null)
    setNotTrained(false)
    fetchPrediction()
  }, [sym, fetchPrediction, clearPoll])

  useEffect(() => () => clearPoll(), [clearPoll])

  const retrain = useCallback(
    async (period = '5y') => {
      clearPoll()
      setTrainingStatus('training')
      setError(null)
      try {
        const r = await fetch(
          `/api/predict/train/${encodeURIComponent(sym)}?period=${encodeURIComponent(period)}`,
          { method: 'POST' },
        )
        const data = await r.json().catch(() => ({}))
        if (!r.ok) {
          throw new Error(
            typeof data.detail === 'string'
              ? data.detail
              : data.message || `HTTP ${r.status}`,
          )
        }
      } catch (e) {
        setTrainingStatus('failed')
        setError(e instanceof Error ? e.message : 'Training failed to start')
        return
      }

      pollRef.current = window.setInterval(async () => {
        try {
          const r = await fetch(
            `/api/predict/train/status/${encodeURIComponent(sym)}`,
          )
          const d = await r.json()
          if (d.status === 'complete') {
            clearPoll()
            setTrainingStatus('complete')
            await fetchPrediction()
          } else if (d.status === 'failed') {
            clearPoll()
            setTrainingStatus('failed')
          }
        } catch {
          /* ignore */
        }
      }, 3000)
    },
    [sym, clearPoll, fetchPrediction],
  )

  return {
    prediction,
    loading,
    error,
    notTrained,
    retrain,
    trainingStatus,
    refetch: fetchPrediction,
  }
}
