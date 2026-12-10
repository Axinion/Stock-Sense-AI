import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiJson } from '../api/client'
import { ArrowUpRightIcon, BeakerIcon, CheckBadgeIcon, CircleStackIcon, ClockIcon, CommandLineIcon, ShieldCheckIcon, SparklesIcon } from '@heroicons/react/24/outline'

const pct=(v) => Number.isFinite(v) ? `${(v*100).toFixed(1)}%` : 'Unavailable'
const number=(v) => Number.isFinite(v) ? v.toFixed(3) : 'Unavailable'
const date=(v) => v ? new Date(v).toLocaleString() : 'Unavailable'

function MetricTable({metrics={}}) {
  return <div className="overflow-x-auto"><table className="w-full text-left text-[11px]"><caption className="sr-only">Model and baseline evaluation</caption><thead className="text-muted"><tr>{['Model','Samples','Accuracy','Balanced accuracy','Log loss ↓','Brier ↓'].map((h) => <th key={h} className="whitespace-nowrap p-2 font-normal">{h}</th>)}</tr></thead><tbody>{Object.entries(metrics).map(([name,m]) => <tr key={name} className="border-t border-navy-border"><th className="p-2 font-medium text-white">{name.replaceAll('_',' ')}</th><td className="p-2">{m.samples}</td><td className="p-2">{pct(m.accuracy)}</td><td className="p-2">{pct(m.balanced_accuracy)}</td><td className="p-2">{number(m.log_loss)}</td><td className="p-2">{number(m.brier_multiclass_sum)}</td></tr>)}</tbody></table></div>
}

function VersionMetrics({model}) {
  const metrics=model.holdout?.metrics || {}
  const accuracy=metrics.xgboost_calibrated?.accuracy
  const baseline=metrics.majority?.accuracy
  const delta=Number.isFinite(accuracy) && Number.isFinite(baseline) ? (accuracy-baseline)*100 : null
  return <div className="model-results-strip">
    <div><span>Held-out accuracy</span><strong>{pct(accuracy)}</strong><div className="model-accuracy-track" aria-hidden="true"><i style={{width:`${Number.isFinite(accuracy) ? accuracy*100 : 0}%`}} /></div></div>
    <div><span>Majority baseline</span><strong>{pct(baseline)}</strong><p className={delta == null || delta < 2 ? 'text-muted' : 'text-teal'}>{delta == null ? 'Comparison unavailable' : `${delta>=0 ? '+' : ''}${delta.toFixed(2)} pts vs baseline`}</p></div>
    <div><span>Calibration error</span><strong>{number(model.readiness.calibration_error)}</strong><p>Screening ceiling · 0.100</p></div>
  </div>
}

export default function ModelsPage() {
  const [params,setParams]=useSearchParams()
  const ticker=(params.get('ticker') || 'AAPL').toUpperCase()
  const [draft,setDraft]=useState(ticker)
  const [data,setData]=useState(null)
  const [log,setLog]=useState(null)
  const [job,setJob]=useState(null)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  const [revision,setRevision]=useState(0)
  useEffect(() => {
    const abort=new AbortController()
    setData(null);setLog(null);setJob(null);setError('');setNotice('')
    async function load() {
      try {
        const result=await apiJson(`/api/predict/management/${encodeURIComponent(ticker)}`, {signal:abort.signal})
        if(abort.signal.aborted) return
        setData(result)
        if(result.management_allowed) {
          const [forecasts,status]=await Promise.all([
            apiJson(`/api/predict/management/${encodeURIComponent(ticker)}/forecasts`,{signal:abort.signal}),
            apiJson(`/api/predict/train/status/${encodeURIComponent(ticker)}`,{signal:abort.signal}),
          ])
          if(!abort.signal.aborted) {setLog(forecasts);setJob(status)}
        }
      } catch(e) {if(!abort.signal.aborted) setError(e.message)}
    }
    void load()
    return () => abort.abort()
  },[ticker,revision])
  const running=job && ['queued','running'].includes(job.status)
  useEffect(() => {
    if(!running) return
    const abort=new AbortController()
    let timer
    const poll=async () => {
      try {
        const next=await apiJson(`/api/predict/train/status/${encodeURIComponent(ticker)}`,{signal:abort.signal})
        if(abort.signal.aborted) return
        setJob(next)
        if(['queued','running'].includes(next.status)) timer=setTimeout(poll,3000)
        else setRevision((n) => n+1)
      } catch(e) {if(!abort.signal.aborted) setError(e.message)}
    }
    timer=setTimeout(poll,3000)
    return () => {abort.abort();clearTimeout(timer)}
  },[ticker,running])
  async function action(path,body) {
    setBusy(true);setError('');setNotice('')
    try {
      const result=await apiJson(path,{method:'POST',headers:{'Content-Type':'application/json'},...(body ? {body:JSON.stringify(body)} : {})})
      if(path.endsWith('/score')) {setLog(result);setNotice(`${result.scored} new outcomes scored.`)}
      else {setRevision((n) => n+1)}
    } catch(e) {setError(e.message)}
    finally {setBusy(false)}
  }
  const allowed=data?.management_allowed
  const eligible=data?.versions.filter((model) => model.readiness.eligible).length || 0
  return <div className="page-shell model-workspace space-y-6">
    <header className="model-hero">
      <div className="model-hero-top"><span className="model-kicker"><span className="model-live-dot" /> LOCAL RESEARCH LAB</span><Link to="/chart" className="model-chart-link">Back to charts <ArrowUpRightIcon className="h-3.5 w-3.5" /></Link></div>
      <div className="model-hero-main"><div><h1 className="page-title">Model Manager<span aria-hidden="true" className="text-teal">.</span></h1><p>Better evidence. More deliberate forecasts.</p><span className="model-hero-description">Inspect evidence, train a candidate, then explicitly activate it. Training never activates a model.</span></div><div className="model-hero-emblem" aria-hidden="true"><div /><BeakerIcon /></div></div>
      <form className="model-search" onSubmit={(e) => {e.preventDefault();setParams({ticker:draft.trim().toUpperCase()});setRevision((n) => n+1)}}><label><span>RESEARCH SYMBOL</span><div><CommandLineIcon className="h-4 w-4 text-teal"/><input aria-label="Model ticker" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={15} /></div></label><button className="action-primary">Inspect models <ArrowUpRightIcon className="h-4 w-4" /></button><span className="model-search-note"><ShieldCheckIcon className="h-4 w-4" />Private artifacts · explicit activation</span></form>
    </header>
    <nav className="model-section-nav" aria-label="Model Manager sections"><a href="#model-setup">01 <span>Workspace</span></a><a href="#model-versions">02 <span>Model library</span></a><a href="#model-tracking">03 <span>Forward results</span></a></nav>
    {error && <p role="alert" className="surface p-4 text-sm text-danger">{error}</p>}
    {notice && <p role="status" className="surface p-4 text-sm text-teal">{notice}</p>}
    {!data && !error && <p role="status" className="text-muted">Reading model artifacts…</p>}
    {data && <>
      <div className="model-summary-grid">{[[CircleStackIcon,'Saved versions',data.versions.length,'Immutable research artifacts'],[CheckBadgeIcon,'Screening passed',eligible,'Eligible for explicit activation'],[ShieldCheckIcon,'Model status',data.active_version ? 'Activated' : 'Inactive',data.active_version ? `Version ${data.active_version.slice(0,8)}` : 'No forecast model selected'],[ClockIcon,'Forward observations',log?.summary.total ?? '—','Recorded before target open']].map(([Icon,label,value,note]) => <div key={label} className="model-summary-card"><div><span>{label}</span><Icon className="h-4 w-4" /></div><strong>{value}</strong><p>{note}</p></div>)}</div>
      <section id="model-setup" className="surface model-control-panel space-y-4 p-5" aria-label="Model setup"><div className="model-panel-heading"><span className="model-icon"><CommandLineIcon className="h-5 w-5" /></span><div><p className="model-overline">Workspace controls</p><h2 className="section-label">{ticker} · {data.active_version ? 'Model activated' : 'Model not activated'}</h2></div><span className={`model-pill ${data.active_version ? 'is-ready' : ''}`}>{data.active_version ? 'Active model' : 'Setup required'}</span></div><p className="text-xs leading-relaxed text-muted">{data.note} Controls are available only in private market mode. The training toggle applies to this server session and resets on restart.</p>
        <div className="flex flex-wrap gap-3"><button className="action-secondary" disabled={!allowed || busy || running} onClick={() => action('/api/predict/management/training',{enabled:!data.training_enabled})}>{data.training_enabled ? 'Disable local training' : 'Enable local training'}</button><button className="action-primary" disabled={!allowed || !data.training_enabled || busy || running} onClick={() => action(`/api/predict/train/${encodeURIComponent(ticker)}`)}>{running ? 'Training in progress…' : 'Train new candidate'}</button>{data.active_version && <button className="action-secondary" disabled={!allowed || busy} onClick={() => action(`/api/predict/management/${ticker}/deactivate`)}>Deactivate model</button>}</div>
        <p className="text-xs text-muted">Training fetches a fresh adjusted-price snapshot and saves it privately. Stale snapshots are rejected. Evaluation runs in a bounded local job; no paid AI service is used.</p>
        {job && job.status !== 'not_started' && <div role="status" className="text-xs text-muted">Latest job: {job.status}{job.error ? ` · ${job.error}` : ''}{running && <button className="ml-3 text-teal underline" disabled={busy} onClick={() => action(`/api/predict/train/jobs/${job.id}/cancel`)}>Cancel training</button>}</div>}
      </section>
      <section id="model-versions" aria-label="Saved model versions" className="space-y-4"><div className="model-library-heading"><div><p className="model-overline">Evidence before activation</p><h2 className="section-label">Saved versions · {data.versions.length}</h2></div><span className="model-pill">Calibrated XGBoost</span></div>{!data.versions.length && <p className="surface p-5 text-sm text-muted">No saved model for {ticker}. Enable local training to prepare a candidate. Demo models cannot be activated for market forecasts.</p>}<div className="model-version-grid">{data.versions.map((model) => <article key={model.version} className={`surface model-version-card min-w-0 space-y-4 p-5 ${model.active ? 'is-active' : ''}`}>
        <div className="flex flex-wrap justify-between gap-3"><div><p className="model-version-title"><span className="model-version-icon"><BeakerIcon className="h-4 w-4" /></span>Calibrated XGBoost</p><p className="mt-2 font-mono text-[10px] text-muted" title={model.version}>VERSION {model.version.slice(0,8)}</p><p className="mt-2 text-xs text-muted">{date(model.trained_at)} · {model.active ? 'ACTIVE' : 'Inactive'} · {model.simulated ? 'Synthetic' : 'Experimental research'}</p></div><button className="action-secondary" disabled={!allowed || busy || model.active || !model.readiness.eligible} onClick={() => action(`/api/predict/management/${ticker}/activate/${model.version}`)}>Activate this version</button></div>
        {model.compatible && <VersionMetrics model={model} />}
        <p className={`model-screening-message text-xs ${model.readiness.eligible ? 'text-teal' : 'text-amber-100'}`}>{model.readiness.eligible ? 'Research screening passed. This does not establish predictive or trading value.' : 'Activation blocked by research screening.'}</p>
        <ul className="list-disc space-y-1 pl-4 text-xs text-muted">{model.readiness.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
        {model.compatible && <><p className="text-xs text-muted">Source: {model.source || 'Unavailable'} · Data: {model.data?.start?.slice(0,10)} through {model.data?.end?.slice(0,10)}. Evaluated model: calibrated XGBoost. Development selection: {model.selected_on_development || 'Unavailable'}.</p>
          <details><summary className="cursor-pointer text-xs text-teal">Evaluation report & calibration</summary><div className="mt-4 space-y-4 text-xs text-muted"><p>Held-out period: {model.holdout.start?.slice(0,10)} to {model.holdout.end?.slice(0,10)}. Lower log loss and Brier score are better. Calibration error: {number(model.readiness.calibration_error)}.</p><MetricTable metrics={model.holdout.metrics} />
            <div className="overflow-x-auto"><table className="w-full text-left text-[11px]"><caption className="mb-2 text-left">Held-out confidence reliability · calibrated XGBoost</caption><thead><tr><th className="p-2">Confidence bin</th><th className="p-2">Count</th><th className="p-2">Mean confidence</th><th className="p-2">Observed accuracy</th></tr></thead><tbody>{model.holdout.metrics.xgboost_calibrated?.reliability?.filter((bin) => bin.count).map((bin) => <tr key={bin.lower} className="border-t border-navy-border"><td className="p-2">{pct(bin.lower)}–{pct(bin.lower+0.1)}</td><td className="p-2">{bin.count}</td><td className="p-2">{pct(bin.confidence)}</td><td className="p-2">{pct(bin.accuracy)}</td></tr>)}</tbody></table></div>
            {model.folds.map((fold) => <div key={fold.fold}><p className="mb-2">Chronological fold {fold.fold+1}: {fold.start?.slice(0,10)} to {fold.end?.slice(0,10)}</p><MetricTable metrics={fold.metrics}/></div>)}<p>{model.readiness.note}</p><p>Activation screening requires three purged chronological folds, improvement over class priors in probability loss, at least 200 held-out observations, a 2-point accuracy improvement over majority, and calibration error ≤0.10. These are operational thresholds, not proof of a predictive edge.</p></div></details></>}
      </article>)}</div></section>
      <section id="model-tracking" className="surface model-tracking-panel space-y-4 p-5" aria-label="Forward forecast tracking"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="model-overline">The next chapter is measured</p><h2 className="section-label">Forward forecast tracking</h2></div><button className="action-secondary" disabled={!allowed || busy} onClick={() => action(`/api/predict/management/${ticker}/forecasts/score`)}>Score completed sessions</button></div><p className="text-xs leading-relaxed text-muted">Forecasts are recorded when requested through the chart/API, only before the target session opens and with fresh source data. The first record per model/origin/target is immutable. Scoring is manual; no background collection runs while the app is closed. Abstentions are tracked separately. Outcomes use adjusted close-to-close returns with the model’s stored threshold.</p>
        {log && <><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Pending',log.summary.pending],['Issued & scored',log.summary.issued_scored],['Accuracy',pct(log.summary.accuracy)],['Coverage',pct(log.summary.coverage)]].map(([label,value]) => <div key={label} className="rounded-xl border border-navy-border p-3"><p className="text-[10px] text-muted">{label}</p><p className="mt-2 font-mono text-lg text-white">{value}</p></div>)}</div><p className="text-xs text-muted">Brier score: {number(log.summary.brier_score)}. {log.summary.scope} Small samples cannot establish dependable performance.</p>
          {log.forecasts.length ? <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="text-muted"><tr>{['Recorded','Target','Model','Decision','Outcome'].map((h) => <th className="p-2" key={h}>{h}</th>)}</tr></thead><tbody>{log.forecasts.map((forecast) => <tr key={forecast.id} className="border-t border-navy-border"><td className="p-2">{date(forecast.recorded_at)}</td><td className="p-2">{forecast.target}</td><td className="p-2 font-mono">{forecast.version.slice(0,8)}</td><td className="p-2">{forecast.decision==='abstained' ? 'Insufficient evidence' : forecast.prediction}</td><td className="p-2">{forecast.outcome ? `${forecast.outcome.direction} · ${forecast.outcome.return_pct.toFixed(2)}%` : 'Pending'}</td></tr>)}</tbody></table></div> : <div className="model-empty-state"><span className="model-icon"><SparklesIcon className="h-5 w-5" /></span><h3>No prospective forecasts recorded yet.</h3><p>Your first eligible forecast starts the record. Outcomes appear only after the target session closes and you score it.</p></div>}</>}
        {!allowed && <p className="text-xs text-muted">Forward tracking requires private market mode.</p>}
      </section>
    </>}
  </div>
}
