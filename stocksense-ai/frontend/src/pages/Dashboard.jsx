import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRightIcon, ArrowTrendingUpIcon, BookOpenIcon, PresentationChartLineIcon, StarIcon } from '@heroicons/react/24/outline'
import api from '../api/client'
import Skeleton from '../components/ui/Skeleton'
import { useResolvedTicker } from '../hooks/useResolvedTicker'
import { useSentiment } from '../hooks/useSentiment'
import { useStockData } from '../hooks/useStockData'
import { useWatchlist } from '../hooks/useWatchlist'
import { useStockStore } from '../store/useStockStore'
import { safeUrl } from '../utils/url'

const indices = [{symbol:'^GSPC',name:'S&P 500'}, {symbol:'^IXIC',name:'Nasdaq Composite'}, {symbol:'^DJI',name:'Dow Jones'}]
const money = (value) => value == null ? '—' : Number(value).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
const percent = (value) => value == null ? 'Unavailable' : `${Number(value) >= 0 ? '+' : ''}${Number(value).toFixed(2)}%`
const tone = (value) => value == null ? 'text-muted' : Number(value) >= 0 ? 'text-success' : 'text-danger'

export default function Dashboard() {
  const navigate = useNavigate()
  const ticker = useResolvedTicker()
  const selected = useStockStore((s) => s.hasSelectedStock)
  const { quote, loading, error } = useStockData(ticker,{historyPeriod:'3mo',historyInterval:'1d',indicatorPeriod:'6mo'})
  const { prices, loading:watchLoading } = useWatchlist()
  const { sentimentData, loading:newsLoading } = useSentiment(ticker,selected)
  const [indexQuotes,setIndexQuotes] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    let current = true
    Promise.all(indices.map(async (index) => {
      try { const {data} = await api.get(`/api/stocks/quote/${encodeURIComponent(index.symbol)}`,{signal:controller.signal}); return {...index,data} }
      catch { return {...index,data:null} }
    })).then((rows) => { if(current) setIndexQuotes(rows) })
    return () => { current=false; controller.abort() }
  },[])
  const openTicker = (symbol) => {
    useStockStore.getState().setActiveTicker(symbol)
    useStockStore.getState().setHasSelectedStock(true)
    navigate('/chart')
  }
  return <div className="page-shell space-y-7">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="page-eyebrow mb-2">Your research, connected</p><h1 className="page-title">Market overview</h1><p className="mt-2 text-sm text-muted">A focused place to discover, research, and keep track.</p></div><Link to="/watchlist" className="action-secondary"><StarIcon className="h-4 w-4" />Your watchlist</Link></div>
    <div className="grid gap-3 sm:grid-cols-3" aria-label="Market pulse">
      {(indexQuotes || indices).map((row) => <div key={row.symbol} className="surface flex items-center justify-between gap-3 px-5 py-4"><div><p className="text-xs text-muted">{row.name}</p>{indexQuotes ? <p className="metric-value mt-1 text-white">{money(row.data?.current_price)}</p> : <Skeleton className="mt-2" width={120} height={28} />}<p className="mt-1 text-[10px] text-muted">{row.data?.as_of ? `Completed close · ${row.data.as_of}` : 'Completed daily snapshot'}</p></div><span className={`rounded-lg border border-current/10 bg-white/[.025] px-2 py-1 font-mono text-xs ${tone(row.data?.percent_change)}`}>{percent(row.data?.percent_change)}</span></div>)}
    </div>
    <section className="overview-hero flex flex-wrap items-center justify-between gap-6" aria-label="Discover news opportunities">
      <div className="max-w-lg"><span className="mb-4 inline-flex items-center gap-2 rounded-full border border-teal/20 bg-teal/[.07] px-2.5 py-1 text-[10px] font-medium text-teal"><span className="h-1.5 w-1.5 rounded-full bg-teal" />DISCOVERY DESK</span><h2 className="text-[28px] font-medium leading-tight tracking-tight text-white sm:text-[34px]">Find the move.<br /><span className="text-teal">Understand the context.</span></h2><p className="mt-3 max-w-md text-sm leading-relaxed text-slate-400">Discover recent company catalysts, compare bullish and bearish evidence, and investigate what the market may already have priced in.</p></div>
      <div className="flex flex-col gap-3"><Link to="/opportunities" className="action-primary">Explore news opportunities<ArrowRightIcon className="h-4 w-4" /></Link><p className="max-w-[210px] text-center text-[10px] leading-relaxed text-muted">Separate pre-market & regular sessions.<br />Provider coverage and timestamps included.</p></div>
    </section>
    <div className="grid gap-3 md:grid-cols-3">{[{to:'/chart',icon:PresentationChartLineIcon,title:'Research a company',description:'Charts, indicators & news'}, {to:'/movers',icon:ArrowTrendingUpIcon,title:'See what’s moving',description:'Top gainers & losers'}, {to:'/journal',icon:BookOpenIcon,title:'Review your decisions',description:'Your practice trade journal'}].map(({to,icon:Icon,title,description}) => <Link key={to} to={to} className="quick-link"><span className="quick-link-icon"><Icon className="h-5 w-5" /></span><span className="min-w-0"><span className="block text-[13px] font-medium text-white">{title}</span><span className="mt-1 block text-[11px] text-muted">{description}</span></span><ArrowRightIcon className="ml-auto h-4 w-4 shrink-0 text-muted" /></Link>)}</div>
    <div className="grid gap-6 xl:grid-cols-[1.15fr_1fr]">
      <section className="surface p-5 sm:p-6" aria-label="Watchlist overview"><div className="mb-5 flex items-center justify-between"><h2 className="section-label">Your watchlist</h2><Link className="text-xs text-teal hover:underline" to="/watchlist">Manage →</Link></div>
        {watchLoading ? <Skeleton height={160} /> : !prices.length ? <div className="flex min-h-44 flex-col items-center justify-center rounded-xl border border-dashed border-navy-border p-6 text-center"><StarIcon className="mb-3 h-7 w-7 text-muted" /><p className="text-sm font-medium text-white">Make this workspace yours</p><p className="mb-4 mt-1 text-xs text-muted">Save a few companies to keep them in view.</p><Link to="/watchlist" className="action-secondary">Build your watchlist</Link></div> : <div className="divide-y divide-navy-border">{prices.slice(0,6).map((row) => <button key={row.ticker} onClick={() => openTicker(row.ticker)} className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-3 text-left hover:bg-white/[.025]"><span className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/[.04] text-[10px] font-semibold text-muted">{row.ticker.slice(0,2)}</span><span className="font-mono text-sm font-semibold text-white">{row.ticker}</span></span><span className="text-right"><span className="block font-mono text-sm text-white">{money(row.price)}</span><span className={`mt-1 block font-mono text-[11px] ${tone(row.change_pct)}`}>{percent(row.change_pct)}</span></span></button>)}</div>}
      </section>
      <section className="surface p-5 sm:p-6" aria-label="Company snapshot"><div className="mb-5 flex items-center justify-between"><h2 className="section-label">Company snapshot</h2><span className="text-[10px] text-muted">Completed daily close</span></div>
        {selected ? loading && !quote ? <Skeleton height={150} /> : <><div className="flex items-start justify-between gap-4"><div><span className="font-mono text-xl font-semibold text-white">{ticker}</span><p className="mt-1 text-xs text-muted">{quote?.company_name || 'Quote unavailable'}</p></div><div className="text-right"><p className="metric-value text-white">{quote ? `$${money(quote.current_price)}` : '—'}</p><p className={`mt-1 font-mono text-xs ${tone(quote?.percent_change)}`}>{percent(quote?.percent_change)}</p></div></div>{error && <p className="mt-3 text-xs text-danger">{error}</p>}<div className="my-6 grid grid-cols-3 gap-3 border-y border-navy-border py-4">{[['High',money(quote?.day_high)],['Low',money(quote?.day_low)],['Volume',quote?.volume == null ? '—' : Number(quote.volume).toLocaleString()]].map(([label,value]) => <div key={label}><p className="text-[10px] text-muted">{label}</p><p className="mt-1 font-mono text-xs text-white">{value}</p></div>)}</div><button className="action-secondary w-full" onClick={() => openTicker(ticker)}>Open company research<ArrowRightIcon className="h-4 w-4" /></button></> : <div className="flex min-h-44 flex-col justify-center"><p className="text-lg font-medium tracking-tight text-white">Start with a company.</p><p className="mb-5 mt-2 text-xs leading-relaxed text-muted">Use the search above, or choose a ticker to open its charts and research.</p><div className="flex flex-wrap gap-2">{['AAPL','NVDA','MSFT','TSLA'].map((symbol) => <button key={symbol} className="rounded-lg border border-navy-border px-3 py-2 font-mono text-xs text-teal hover:border-teal/50" onClick={() => openTicker(symbol)}>{symbol}</button>)}</div></div>}
      </section>
    </div>
    {selected && <section className="surface p-5 sm:p-6" aria-label="Company headlines"><div className="mb-5 flex items-center justify-between"><div><h2 className="section-label">In the news <span className="ml-2 font-mono text-xs text-muted">{ticker}</span></h2><p className="mt-1 text-[11px] text-muted">Reporting to inform your research, not explain every price move.</p></div><Link className="shrink-0 text-xs text-teal" to="/chart">All research →</Link></div>{newsLoading ? <Skeleton height={80} /> : !sentimentData?.articles?.length ? <p className="py-4 text-sm text-muted">No company headlines available.</p> : <div className="grid gap-4 md:grid-cols-3">{sentimentData.articles.slice(0,3).map((a) => <article key={a.id || a.title} className="rounded-xl border border-navy-border p-4"><p className="mb-3 text-[10px] uppercase tracking-wider text-muted">{a.source || 'Source unavailable'}</p>{safeUrl(a.url) ? <a className="text-sm font-medium leading-relaxed text-white hover:text-teal" href={safeUrl(a.url)} target="_blank" rel="noreferrer">{a.title}</a> : <h3 className="text-sm font-medium leading-relaxed text-white">{a.title}</h3>}<p className="mt-4 text-[10px] text-muted">{a.published_at ? new Date(a.published_at).toLocaleDateString() : 'Date unavailable'}</p></article>)}</div>}</section>}
    <p className="text-center text-[10px] text-muted">A workspace for informed research. Every data source has limits; keep the evidence in view.</p>
  </div>
}
