import { usePrediction } from '../../hooks/usePrediction'
import { useRuntimeConfig } from '../../hooks/useRuntimeConfig'

export function PredictionBadge({ ticker }) {
  const { prediction:p, loading, error, retrain, trainingStatus, refetch } = usePrediction(ticker)
  const config = useRuntimeConfig()
  return <section aria-label="Price prediction" aria-live="polite" className="w-full max-w-[280px] rounded-xl border border-navy-border bg-[#161B22] p-3 text-xs text-muted shadow-lg">
    <h2 className="mb-3 text-sm font-semibold text-white">🔮 Next-session direction</h2>
    {loading ? <p>Loading prediction…</p> : null}
    {error ? <p role="alert">{error} <button onClick={refetch} className="text-teal underline">Retry</button></p> : null}
    {p ? <>
      <p className="font-semibold text-teal">{p.status} · {p.simulated ? 'SIMULATED' : 'research only'}</p>
      <p className="my-3 font-mono text-3xl text-white">{p.prediction}</p>
      <p>{(p.confidence * 100).toFixed(1)}% maximum class probability</p>
      <p>{p.calibration}</p><p>{p.stale ? 'Stale source data — check forecast origin' : 'Latest available completed source bar'}</p>
      <div className="my-3 flex h-3 overflow-hidden rounded" aria-label="Probability distribution">
        {['up','sideways','down'].map((label,i) => <div key={label} title={`${label}: ${(p.probabilities[label]*100).toFixed(1)}%`} className={['bg-success','bg-yellow-400','bg-danger'][i]} style={{ width:`${p.probabilities[label]*100}%` }} />)}
      </div>
      <p>{Object.entries(p.probabilities).map(([k,v]) => `${k} ${(v*100).toFixed(1)}%`).join(' · ')}</p>
      <details className="mt-3"><summary className="cursor-pointer text-teal">Forecast provenance and evaluation</summary><dl className="mt-2 space-y-1">
        <div>Origin: {p.forecast_origin} after close</div>
        <div>Target session: {p.target_session}</div>
        <div>Horizon: {p.horizon_sessions} trading session · threshold ±{p.threshold*100}%</div>
        <div className="break-all">Model: {p.model_version}</div>
        <div>Held-out accuracy: {p.model_accuracy == null ? 'unavailable' : `${(p.model_accuracy*100).toFixed(1)}%`}</div>
        <div>Majority baseline: {p.baseline_accuracy == null ? 'unavailable' : `${(p.baseline_accuracy*100).toFixed(1)}%`}</div>
        {p.evaluation_interval ? <div>Evaluation: {p.evaluation_interval.join(' to ')}</div> : null}
      </dl></details>
      <p className="mt-3">{p.cache_note}</p>
    </> : null}
    {config?.training_enabled ? <button disabled={trainingStatus==='training'} onClick={retrain} className="mt-3 rounded border border-teal px-2 py-1 text-teal">{trainingStatus==='training' ? 'Training…' : 'Start research training'}</button> : <p className="mt-3">Training disabled in this session.</p>}
    <p className="mt-2">Educational research. No demonstrated predictive edge.</p>
  </section>
}
