import { usePrediction } from '../../hooks/usePrediction'
import { Link } from 'react-router-dom'
import { SparklesIcon, LockClosedIcon, ArrowUpRightIcon } from '@heroicons/react/24/outline'

export function PredictionBadge({ ticker }) {
  const { prediction:p, loading, error, notTrained, refetch } = usePrediction(ticker)
  return <section aria-label="Price prediction" aria-live="polite" className="prediction-premium w-full max-w-[300px] p-4 text-xs text-muted">
    <div className="mb-4 flex items-center gap-2"><SparklesIcon className="h-4 w-4 text-teal" /><h2 className="text-xs font-semibold text-white">Next-session direction</h2><span className="ml-auto text-[8px] uppercase tracking-wider text-muted">Research</span></div>
    {loading ? <p>Loading prediction…</p> : null}
    {error ? <div role="status" className="prediction-empty">{notTrained && <span className="model-icon mb-3"><LockClosedIcon className="h-5 w-5" /></span>}<p className="font-medium text-white">{notTrained ? `${ticker} model not activated` : 'Prediction unavailable'}</p><p className="mt-2">{notTrained ? 'Review saved models and their evaluation results in Model Manager. Training and activation are separate.' : error}</p>{!notTrained && <button onClick={refetch} className="mt-2 text-teal underline">Retry data request</button>}</div> : null}
    {p ? <>
      <p className="font-semibold text-teal">{p.status} · {p.simulated ? 'SIMULATED' : 'research only'}</p>
      <p className="my-3 font-mono text-3xl text-white">{p.decision === 'abstained' ? 'Insufficient evidence' : p.prediction}</p>
      {p.abstention_reasons?.map((reason) => <p key={reason} className="mb-2 text-amber-100">{reason}</p>)}
      <p>{(p.confidence * 100).toFixed(1)}% maximum class probability{p.decision === 'abstained' ? ' · withheld forecast' : ''}</p>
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
    <Link to={`/models?ticker=${encodeURIComponent(ticker)}`} className="prediction-setup-link">Model setup & status <ArrowUpRightIcon className="h-3.5 w-3.5" /><span className="sr-only">→</span></Link>

    <p className="mt-2">Educational research. No demonstrated predictive edge.</p>
  </section>
}
