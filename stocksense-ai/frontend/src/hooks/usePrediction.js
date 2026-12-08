import { useCallback, useEffect, useRef, useState } from 'react'
import { apiJson } from '../api/client'

export function usePrediction(ticker) {
  const sym = String(ticker || 'AAPL').toUpperCase()
  const [state, setState] = useState({ prediction:null, loading:true, error:null, notTrained:false, trainingStatus:'idle' })
  const [reload, setReload] = useState(0)
  const controller = useRef(null)
  const generation = useRef(0)
  const refresh = useCallback(() => setReload((n) => n+1), [])
  useEffect(() => {
    const current = ++generation.current
    const abort = new AbortController()
    controller.current = abort
    apiJson(`/api/predict/${encodeURIComponent(sym)}`, { signal:abort.signal })
      .then((prediction) => { if (generation.current === current) setState({ symbol:sym, prediction, loading:false, error:null, notTrained:false, trainingStatus:'idle' }) })
      .catch((e) => { if (!abort.signal.aborted && generation.current === current) setState({ symbol:sym, prediction:null, loading:false, error:e.message, notTrained:e.status === 404, trainingStatus:'idle' }) })
    return () => { abort.abort(); if (generation.current === current) generation.current = current + 1 }
  }, [sym, reload])
  const retrain = useCallback(async () => {
    const current = generation.current
    const signal = controller.current?.signal
    setState((s) => ({ ...s, trainingStatus:'training', error:null }))
    try {
      await apiJson(`/api/predict/train/${encodeURIComponent(sym)}`, { method:'POST', signal })
      for (let attempt=0; attempt<30; attempt++) {
        await new Promise((resolve, reject) => {
          const finish = () => { signal?.removeEventListener('abort', stop); resolve() }
          const timer = setTimeout(finish, Math.min(1000 * 1.3 ** attempt, 15000))
          const stop = () => { clearTimeout(timer); reject(new DOMException('Aborted','AbortError')) }
          signal?.addEventListener('abort', stop, { once:true })
        })
        if (generation.current !== current) return
        const job = await apiJson(`/api/predict/train/status/${encodeURIComponent(sym)}`, { signal })
        if (job.status === 'succeeded') { refresh(); return }
        if (['failed','cancelled'].includes(job.status)) throw new Error(job.error || `Training ${job.status}`)
      }
      throw new Error('Training still running; check again later')
    } catch (e) {
      if (generation.current === current && e.name !== 'AbortError') setState((s) => ({ ...s, trainingStatus:'failed', error:e.message }))
    }
  }, [sym, refresh])
  const visible = state.symbol === sym ? state : { prediction:null, loading:true, error:null, notTrained:false, trainingStatus:'idle' }
  return { ...visible, retrain, refetch:refresh }
}
