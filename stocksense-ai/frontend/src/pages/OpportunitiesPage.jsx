import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowPathIcon, ArrowRightIcon, ArrowTrendingDownIcon, ArrowTrendingUpIcon, LightBulbIcon, ArrowTopRightOnSquareIcon, ClockIcon, InformationCircleIcon } from '@heroicons/react/24/outline'
import api from '../api/client'
import { useStockStore } from '../store/useStockStore'
import { safeUrl } from '../utils/url'

const dateLabel = (value) => value ? new Date(value).toLocaleString('en-US', {timeZone:'America/New_York',timeZoneName:'short'}) : 'Unavailable'
const categoryLabel = (value) => String(value || 'company event').replaceAll('_',' ')

function OpportunityCard({ candidate, rank, simulated }) {
  const [reaction, setReaction] = useState(candidate.reaction)
  const [checking, setChecking] = useState(false)
  const controller = useRef(null)
  const navigate = useNavigate()
  useEffect(() => () => controller.current?.abort(), [])
  const bullish = candidate.direction === 'bullish'
  const openChart = () => {
    useStockStore.getState().setActiveTicker(candidate.symbol)
    useStockStore.getState().setHasSelectedStock(true)
    navigate('/chart')
  }
  const checkReaction = async () => {
    controller.current?.abort()
    controller.current = new AbortController()
    setChecking(true)
    try {
      const {data} = await api.get(`/api/opportunities/${encodeURIComponent(candidate.symbol)}/reaction`, {params:{published_at:candidate.earliest_scanned_news_at},signal:controller.current.signal,timeout:25000})
      setReaction(data)
    } catch (error) {
      if (error.code !== 'ERR_CANCELED') setReaction({status:'unavailable',note:'Price reaction unavailable. Do not assume the market has not reacted.'})
    } finally { setChecking(false) }
  }
  return <li className="opportunity-card p-4 sm:p-5">
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3"><span className="pt-1 font-mono text-[10px] text-muted">0{rank}</span><div className="min-w-0"><button onClick={openChart} className="font-mono text-lg font-semibold text-white hover:text-teal">{candidate.symbol}</button><p className="mt-1 truncate text-[11px] capitalize text-muted">{categoryLabel(candidate.category)}</p></div></div>
      <div className="text-right"><p className={`font-mono text-xl font-semibold ${bullish ? 'text-success' : 'text-danger'}`}>{candidate.score.toFixed(1)}<span className="ml-1 text-[11px] font-normal text-muted">/100</span></p><span className="text-[9px] text-muted">Catalyst score · experimental</span></div>
    </div>
    <div role="meter" aria-label={`${candidate.symbol} experimental catalyst score`} aria-valuenow={candidate.score} aria-valuemin={0} aria-valuemax={100} className="my-4 h-1 overflow-hidden rounded-full bg-white/[.05]"><div className={`h-full rounded-full ${bullish ? 'bg-success/70' : 'bg-danger/70'}`} style={{width:`${candidate.score}%`}} /></div>
    <h3 className="text-sm font-medium leading-relaxed text-white">{candidate.title || candidate.evidence.find((article) => article.direction === candidate.direction)?.title}</h3>
    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-muted">{candidate.reasoning}</p>
    <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px] text-muted"><span className="rounded-md border border-navy-border px-2 py-1">{candidate.supporting_count} supporting {candidate.supporting_count === 1 ? 'story' : 'stories'}</span>{candidate.opposing_count > 0 && <span className="rounded-md border border-amber-400/20 px-2 py-1 text-amber-200">{candidate.opposing_count} opposing</span>}<span>News confidence: {candidate.news_confidence}</span></div>
    <p className="mt-3 flex items-center gap-1.5 text-[10px] text-muted"><ClockIcon className="h-3 w-3" />Latest article {dateLabel(candidate.latest_news_at)}</p>
    <details className="mt-4 border-t border-navy-border pt-3"><summary className="cursor-pointer text-xs font-medium text-teal">Evidence & score breakdown</summary>
      <p className="mt-3 text-[10px] leading-relaxed text-muted">{candidate.analysis_source}. This interpretation is unverified; read the original sources.</p>
      <dl className="my-3 grid grid-cols-2 gap-2 rounded-lg bg-black/10 p-3 text-[10px]">{Object.entries(candidate.components).map(([key,value]) => <div key={key} className="flex justify-between gap-2"><dt className="capitalize text-muted">{key.replaceAll('_',' ')}</dt><dd className="font-mono text-white">{value}</dd></div>)}</dl>
      <ul className="divide-y divide-navy-border">{candidate.evidence.map((article) => <li key={article.id} className="py-3"><p className="mb-1 text-[9px] uppercase tracking-wide text-muted">{article.publisher} · {article.direction}</p>{safeUrl(article.url) ? <a href={safeUrl(article.url)} target="_blank" rel="noreferrer" className="text-xs leading-relaxed text-white hover:text-teal">{article.title}<ArrowTopRightOnSquareIcon className="ml-1 inline h-3 w-3" /></a> : <p className="text-xs text-white">{article.title}</p>}<p className="mt-1 text-[9px] text-muted">Published {dateLabel(article.published_at)} · Evidence {article.id}</p></li>)}</ul>
    </details>
    <div className="mt-3 rounded-xl border border-navy-border bg-black/10 p-3">
      {reaction?.status === 'available' ? <><p className="text-xs text-white">Observed reaction <span className={`ml-2 font-mono ${reaction.change_pct >= 0 ? 'text-success' : 'text-danger'}`}>{reaction.change_pct >= 0 ? '+' : ''}{reaction.change_pct.toFixed(2)}%</span></p><p className="mt-1 text-[10px] text-muted">${reaction.before_price.toFixed(2)} → ${reaction.latest_price.toFixed(2)} · Latest bar {dateLabel(reaction.latest_as_of)}</p></> : <p className="text-xs text-muted">{reaction?.status === 'not_checked' ? 'Has the price already reacted?' : simulated ? 'Simulated candidate — no observed reaction claimed.' : 'Price reaction unavailable.'}</p>}
      <p className="mt-2 text-[10px] leading-relaxed text-muted">{reaction?.note}</p>
      {!simulated && <button disabled={checking} onClick={checkReaction} className="mt-3 text-[11px] font-medium text-teal disabled:opacity-50">{checking ? 'Checking completed price bars…' : reaction?.status === 'available' ? 'Refresh price reaction' : 'Check price reaction'} →</button>}
    </div>
  </li>
}

export default function OpportunitiesPage() {
  const [hours,setHours] = useState(48)
  const [source,setSource] = useState('auto')
  const [refresh,setRefresh] = useState(0)
  const [data,setData] = useState(null)
  const [loading,setLoading] = useState(true)
  const [error,setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    let current = true
    async function load() {
      setLoading(true); setError(''); setData(null)
      try {
        const response = await api.get('/api/opportunities', {params:{hours,source},signal:controller.signal,timeout:45000})
        if(current) setData(response.data)
      } catch (e) { if(current) setError(e.message || 'News scan unavailable') }
      finally { if(current) setLoading(false) }
    }
    void load()
    return () => { current=false;controller.abort() }
  },[hours,source,refresh])
  const sourceName = data?.source === 'alphai' ? 'AlphAI ticker-linked news' : data?.source === 'demo' ? 'Synthetic demonstration' : 'Yahoo public news search (unofficial)'
  return <div className="page-shell space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="page-eyebrow mb-2">News-led discovery</p><h1 className="page-title">News opportunities</h1><p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">Find company catalysts before choosing a chart. Up to five bullish and five bearish research candidates, ranked within the sampled news feed.</p></div><button aria-label="Refresh opportunities" className="action-secondary" disabled={loading} onClick={() => setRefresh((n) => n+1)}><ArrowPathIcon className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /><span className="hidden sm:inline">Refresh scan</span></button></div>
    <div className="opportunity-notice"><InformationCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-teal" /><p>Experimental catalyst scores are <strong className="font-medium text-white">not probabilities or trade signals</strong>. News may already be reflected in price. Bearish candidates are not verified as available to short.</p></div>
    <div className="surface flex flex-wrap items-end gap-4 p-4"><label className="text-[11px] text-muted">News window<select aria-label="News window" value={hours} onChange={(e) => setHours(Number(e.target.value))} className="workspace-input mt-1.5 min-w-36"><option value={24}>Past 24 hours</option><option value={48}>Past 48 hours</option><option value={72}>Past 3 days</option></select></label><label className="text-[11px] text-muted">News source<select aria-label="Opportunity news source" value={source} onChange={(e) => setSource(e.target.value)} className="workspace-input mt-1.5 min-w-48"><option value="auto">Auto · AlphAI when configured</option><option value="alphai">AlphAI</option><option value="yahoo">Public news search · fallback</option></select></label><Link to="/movers" className="ml-auto flex min-h-10 items-center gap-2 text-xs text-teal">Already-moving stocks<ArrowRightIcon className="h-3 w-3" /></Link></div>
    {loading && <div role="status" className="surface flex items-center gap-3 p-6 text-sm text-muted"><LightBulbIcon className="h-5 w-5 animate-pulse text-teal" />Scanning recent company news and checking directional evidence…</div>}
    {error && <p role="alert" className="surface p-5 text-sm text-danger">{error}<button className="ml-3 underline" onClick={() => setRefresh((n) => n+1)}>Retry scan</button></p>}
    {data && <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[['Source',sourceName],['Articles sampled',data.scanned_articles],['Eligible tickers',data.eligible_tickers],['Snapshot',dateLabel(data.generated_at)]].map(([label,value]) => <div key={label} className="surface p-4"><p className="text-[10px] text-muted">{label}</p><p className="mt-2 text-xs font-medium leading-relaxed text-white">{value}</p></div>)}</div>
      {data.simulated && <p className="text-xs font-medium text-teal">SIMULATED OPPORTUNITIES — authored examples, not live stock news.</p>}
      {data.reason && <div role="status" className="rounded-xl border border-amber-300/15 bg-amber-200/[.03] p-4 text-xs leading-relaxed text-amber-100">{data.reason}{data.status === 'needs_configuration' && <a href="https://alphai.io/developers" target="_blank" rel="noreferrer" className="ml-2 underline">Get an AlphAI key</a>}</div>}
      <div className="grid items-start gap-5 lg:grid-cols-2">{[['bullish','Bullish candidates','Long-side research',ArrowTrendingUpIcon],['bearish','Bearish candidates','Downside research',ArrowTrendingDownIcon]].map(([side,title,subtitle,Icon]) => <section key={side} aria-label={title} className="min-w-0"><div className="mb-4 flex items-center justify-between"><div className="flex items-center gap-3"><span className={`flex h-10 w-10 items-center justify-center rounded-xl border ${side === 'bullish' ? 'border-success/20 bg-success/[.05] text-success' : 'border-danger/20 bg-danger/[.05] text-danger'}`}><Icon className="h-5 w-5" /></span><div><h2 className="section-label">{title}</h2><p className="mt-1 text-[10px] text-muted">{subtitle} · up to 5</p></div></div><span className="font-mono text-xs text-muted">{data[side].length}/5</span></div>{data[side].length ? <ol className="space-y-4">{data[side].map((candidate,index) => <OpportunityCard key={`${data.generated_at}-${candidate.symbol}`} candidate={candidate} rank={index+1} simulated={data.simulated} />)}</ol> : <div className="surface p-8 text-center text-sm text-muted">No qualifying {side} catalysts in this sample. Neutral or ambiguous news does not fill an empty slot.</div>}</section>)}</div>
      <details className="surface p-5"><summary className="cursor-pointer text-xs font-medium text-teal">How these rankings work & coverage limits</summary><div className="mt-4 space-y-3 text-xs leading-relaxed text-muted"><p>{data.methodology}</p><p>{data.coverage}</p><p>Source: {sourceName}. {data.truncated ? 'This scan is bounded; additional news may exist beyond the retrieved sample.' : ''} Cached up to {data.cache_seconds/60} minutes to limit API usage. Version {data.score_version}.</p><p>Mixed-direction tickers excluded: {data.mixed_excluded.length ? data.mixed_excluded.join(', ') : 'none in this sample'}. Provider confidence describes its news interpretation, not a calibrated probability of returns.</p><p>Price-reaction checks use delayed/unknown-delay completed 15-minute bars around the earliest article found in this scan. That article may not be the first public disclosure. Neither a past reaction nor an absence of movement establishes what happens next.</p></div></details>
    </>}
  </div>
}
