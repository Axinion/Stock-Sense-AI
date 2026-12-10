import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../api/client'
import { ArrowPathIcon, ArrowRightIcon, ArrowTrendingUpIcon, ArrowTrendingDownIcon, NewspaperIcon, AdjustmentsHorizontalIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import { useStockStore } from '../store/useStockStore'
import { safeUrl } from '../utils/url'

function timeLabel(value) {
  if (!value) return 'Unavailable'
  return new Date(value).toLocaleString('en-US', { timeZone:'America/New_York', timeZoneName:'short' })
}

export default function MoversPage() {
  const [session, setSession] = useState('premarket')
  const [filters, setFilters] = useState({ price:1, volume:10000 })
  const [price, setPrice] = useState('1')
  const [volume, setVolume] = useState('10000')
  const [refresh, setRefresh] = useState(0)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(null)
  const [lookupTicker, setLookupTicker] = useState('')
  const [lookupName, setLookupName] = useState('')
  const [news, setNews] = useState(null)
  const [newsLoading, setNewsLoading] = useState(false)
  const navigate = useNavigate()
  const newsPanel = useRef(null)
  const inspect = (row) => {
    setSelected(row)
    if (window.matchMedia('(max-width: 1279px)').matches) newsPanel.current?.scrollIntoView({ behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block:'start' })
  }

  useEffect(() => {
    const controller = new AbortController()
    let current = true
    async function load() {
      setLoading(true)
      setData(null)
      setSelected(null)
      setError('')
      try {
        const response = await api.get('/api/stocks/movers', { params:{ session, min_price:filters.price, min_volume:filters.volume }, signal:controller.signal, timeout:30000 })
        if (current) setData(response.data)
      } catch (e) { if (current) setError(e.message || 'Movers unavailable') }
      finally { if (current) setLoading(false) }
    }
    void load()
    return () => { current = false; controller.abort() }
  }, [session, filters, refresh])

  useEffect(() => {
    if (!selected) return
    const controller = new AbortController()
    let current = true
    async function load() {
      setNewsLoading(true)
      setNews(null)
      try {
        const response = await api.get(`/api/stocks/movers/${encodeURIComponent(selected.symbol)}/news`, { params:{ name:selected.name }, signal:controller.signal, timeout:30000 })
        if (current) setNews(response.data)
      } catch { if (current) setNews({ articles:[], explanation:'News unavailable. The cause of this move is unconfirmed.' }) }
      finally { if (current) setNewsLoading(false) }
    }
    void load()
    return () => { current = false; controller.abort() }
  }, [selected])

  const chart = (row) => {
    useStockStore.getState().setActiveTicker(row.symbol)
    useStockStore.getState().setHasSelectedStock(true)
    navigate('/chart')
  }

  return <div className="page-shell space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="page-eyebrow mb-2">The discovery desk</p><h1 className="page-title">Market movers</h1><p className="mt-2 text-sm text-muted">Price moves, with company context.</p></div><button type="button" aria-label="Refresh movers" disabled={loading} onClick={() => setRefresh((n) => n + 1)} className="action-secondary"><ArrowPathIcon className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /><span className="hidden sm:inline">Refresh movers</span></button></div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="session-tabs" aria-label="Market session">{[['premarket','Pre-market'],['regular','Regular session']].map(([key,label]) => <button key={key} type="button" aria-pressed={session === key} onClick={() => setSession(key)}>{label}</button>)}</div>
      <span className="rounded-full border border-navy-border bg-white/[.02] px-3 py-1.5 text-[10px] text-muted">US stocks <span className="mx-2 text-slate-600">/</span> Percentage change <span className="mx-2 text-slate-600">/</span> Top 5 each</span>
    </div>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{[['Leading gainer',data?.gainers?.[0],true],['Leading decliner',data?.losers?.[0],false]].map(([title,row,up]) => <div key={title} className="surface flex items-center justify-between gap-3 px-5 py-4"><div><p className="text-[11px] text-muted">{title}</p><p className="mt-2 font-mono text-lg font-semibold text-white">{row?.symbol || '—'} <span className={`ml-2 text-base ${up ? 'text-success' : 'text-danger'}`}>{row ? `${row.change_pct > 0 ? '+' : ''}${row.change_pct.toFixed(2)}%` : ''}</span></p></div>{up ? <ArrowTrendingUpIcon className="h-7 w-7 text-success/70" /> : <ArrowTrendingDownIcon className="h-7 w-7 text-danger/70" />}</div>)}<div className="surface col-span-2 px-5 py-3 sm:col-span-1 sm:py-4"><p className="text-[11px] text-muted">Snapshot session</p><p className="mt-2 text-lg font-medium tracking-tight text-white">{data?.session_date || '—'}</p><p className="mt-1 text-[10px] text-muted">{session === 'premarket' ? 'Pre-market' : 'Regular session'} · {data?.simulated ? 'Simulated data' : 'Delay unknown'}</p></div></div>
    <details className="surface filters-disclosure"><summary className="flex cursor-pointer flex-wrap items-center gap-3 px-4 py-3 text-xs text-white"><AdjustmentsHorizontalIcon className="h-4 w-4 text-muted" /><span className="font-medium">Filters</span><span className="text-muted">Price ≥ ${filters.price} · Volume ≥ {filters.volume.toLocaleString()}</span><span className="ml-auto text-muted">Adjust +</span></summary><form className="flex flex-wrap items-end gap-3 border-t border-navy-border p-4 text-xs text-white" onSubmit={(e) => { e.preventDefault(); setFilters({ price:Number(price), volume:Number(volume) }) }}><label>Minimum price ($)<input className="workspace-input mt-1.5 w-32" type="number" min="0.01" max="10000" step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} /></label><label>Minimum session volume<input className="workspace-input mt-1.5 w-44" type="number" min="0" max="1000000000" step="1" required value={volume} onChange={(e) => setVolume(e.target.value)} /></label><button className="action-secondary" type="submit">Apply filters</button></form></details>
    {loading && <p role="status" className="text-sm text-muted">Loading market movers…</p>}
    {error && <div role="alert" className="rounded-xl border border-danger/25 bg-danger/[.04] p-4 text-sm text-danger">{error} <button className="ml-3 underline" onClick={() => setRefresh((n) => n+1)}>Try again</button></div>}
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_310px]">
      <div className="min-w-0 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">{[['gainers','Top 5 gainers',ArrowTrendingUpIcon],['losers','Top 5 losers',ArrowTrendingDownIcon]].map(([side,title,Icon]) => <section key={side} aria-label={title} className="surface min-w-0 overflow-hidden">
          <div className="flex items-center justify-between border-b border-navy-border p-4"><h2 className="section-label flex items-center gap-2"><Icon className={`h-4 w-4 ${side === 'gainers' ? 'text-success' : 'text-danger'}`} />{title}</h2><span className="text-[10px] text-muted">{data?.[side]?.length ?? '—'} stocks</span></div>
          <div className="mover-row mover-table-head"><span>#</span><span>Company</span><span className="text-right">Price</span><span className="text-right">Change</span><span /></div>
          {loading ? <div className="space-y-4 p-4">{[0,1,2,3,4].map((n) => <div key={n} className="h-12 animate-pulse rounded-lg bg-white/[.025]" />)}</div> : !data?.[side]?.length ? <p className="px-5 py-10 text-center text-xs text-muted">No matching movers available.</p> : <ol>{data[side].map((row,index) => <li key={row.symbol} className={`mover-row ${selected?.symbol === row.symbol ? 'is-selected' : ''}`}>
            <span className="self-start pt-1 font-mono text-[10px] text-muted">{String(index+1).padStart(2,'0')}</span><div className="min-w-0"><button type="button" onClick={() => chart(row)} className="font-mono text-[13px] font-semibold text-white hover:text-teal">{row.symbol}</button><p title={row.name} className="mt-1 truncate text-[10px] text-muted">{row.name}</p><time dateTime={row.as_of} title={`Provider timestamp ${timeLabel(row.as_of)}`} className="mt-1 block text-[9px] text-slate-500">{new Date(row.as_of).toLocaleTimeString('en-US',{ timeZone:'America/New_York', hour:'2-digit', minute:'2-digit' })} ET</time></div><span className="self-start pt-1 text-right font-mono text-[11px] text-white">${row.price.toFixed(2)}</span><span className={`self-start rounded-md px-1 py-1 text-right font-mono text-[11px] ${row.change_pct > 0 ? 'bg-success/[.07] text-success' : 'bg-danger/[.07] text-danger'}`}>{row.change_pct > 0 ? '+' : ''}{row.change_pct.toFixed(2)}%</span><button type="button" aria-label={`News context for ${row.symbol}`} title={`News context for ${row.symbol}`} onClick={() => inspect(row)} className="flex h-8 w-7 items-center justify-center self-start rounded-md text-muted transition hover:bg-teal/10 hover:text-teal"><NewspaperIcon className="h-4 w-4" /></button>
          </li>)}</ol>}
        </section>)}</div>
        {data && <div className="space-y-2 rounded-xl border border-navy-border bg-white/[.015] p-4 text-[10px] leading-relaxed text-muted"><p className="text-teal">{data.simulated ? 'SIMULATED MOVERS — sample data' : data.source}</p><p>Retrieved {timeLabel(data.retrieved_at)} · Cached up to {data.cache_seconds}s</p>{data.reason && <p role="status">{data.reason}</p>}<details><summary className="cursor-pointer text-slate-300">Coverage & data notes</summary><div className="mt-2 space-y-1"><p>{data.universe}</p><p>{data.basis}</p><p>Provider timestamps are not verified last-trade times. Delay is unknown. News is context, not proof of causation. The chart page uses completed daily closes.</p></div></details></div>}
      </div>
      <div ref={newsPanel} className="min-w-0 scroll-mt-24 space-y-4 xl:sticky xl:top-24">
        <section className="surface p-4"><div className="mb-4 flex items-center gap-2"><MagnifyingGlassIcon className="h-4 w-4 text-teal" /><h2 className="section-label">Company lookup</h2></div><form className="space-y-3 text-xs text-muted" onSubmit={(e) => { e.preventDefault(); inspect({ symbol:lookupTicker.trim().toUpperCase(), name:lookupName.trim() }) }}><label className="block">Ticker<input aria-label="News ticker" required maxLength={20} pattern="[A-Za-z][A-Za-z0-9.-]{0,19}" value={lookupTicker} onChange={(e) => setLookupTicker(e.target.value)} placeholder="e.g. MOD" className="workspace-input mt-1.5 w-full uppercase" /></label><label className="block">Company name (optional)<input maxLength={160} value={lookupName} onChange={(e) => setLookupName(e.target.value)} placeholder="e.g. Modexus" className="workspace-input mt-1.5 w-full" /></label><button type="submit" className="action-secondary w-full">Find news context<ArrowRightIcon className="h-3 w-3" /></button></form></section>
        <section aria-label="Company news context" className="surface p-4">
          {selected ? <><p className="page-eyebrow mb-2">Company intelligence</p><h2 className="text-lg font-semibold tracking-tight text-white">{selected.symbol}: possible catalysts and recent news</h2><p className="mt-1 truncate text-[11px] text-muted">{selected.name}</p>{newsLoading ? <p role="status" className="py-6 text-sm text-muted">Finding company headlines…</p> : news && <><p className="mt-3 text-[11px] leading-relaxed text-muted">{news.explanation}</p>{!!news.possible_catalysts?.length && <div className="mt-4 rounded-xl border border-teal/15 bg-teal/[.04] p-3"><p className="mb-2 text-[10px] font-medium text-white">Topics mentioned — not confirmed causes</p><div className="space-y-1 text-[11px] text-teal">{news.possible_catalysts.map((item) => <p key={item.topic}>{item.topic} · {item.article_ids.length} headline(s)</p>)}</div></div>}<p className="mt-4 text-[10px] leading-relaxed text-muted">Past {news.window_hours || 72} hours. Verify company-name matches against the original reporting.</p><ul className="mt-3 divide-y divide-navy-border">{news.articles?.map((a) => <li key={a.id} className="py-4"><p className="mb-2 text-[9px] uppercase tracking-wider text-muted">{a.source}</p>{safeUrl(a.url) ? <a href={safeUrl(a.url)} target="_blank" rel="noreferrer" className="text-[12px] font-medium leading-relaxed text-white hover:text-teal">{a.title}</a> : <p className="text-[12px] font-medium leading-relaxed text-white">{a.title}</p>}<p className="mt-2 text-[9px] leading-relaxed text-muted">Published {timeLabel(a.published_at)} · {a.id}</p>{!safeUrl(a.url) && <p className="mt-1 text-[9px] text-slate-500">Provider supplied no original article link.</p>}</li>)}</ul></>}</> : <div className="flex min-h-52 flex-col items-center justify-center text-center"><span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-teal/20 bg-teal/[.05] text-teal"><NewspaperIcon className="h-6 w-6" /></span><h2 className="text-sm font-medium text-white">A move is a starting point.</h2><p className="mt-2 max-w-60 text-xs leading-relaxed text-muted">Select the news icon beside a stock to explore recent headlines and possible catalysts.</p></div>}
        </section>
      </div>
    </div>
  </div>
}
