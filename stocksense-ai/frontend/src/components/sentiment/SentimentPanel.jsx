import { useSentiment } from '../../hooks/useSentiment'
import { ArticleCard } from './ArticleCard'

export function SentimentPanel({ ticker }) {
  const { sentimentData:d, loading, error, refetch } = useSentiment(ticker)
  return <section aria-label="News sentiment" aria-live="polite" className="rounded-lg border border-navy-border bg-navy-card p-6">
    <div className="mb-4 flex justify-between"><h2 className="text-lg font-semibold text-white">📰 News Sentiment</h2><button onClick={refetch} className="text-teal">Refresh</button></div>
    {loading ? <p role="status">Loading news…</p> : null}
    {error ? <p role="alert">{error}</p> : null}
    {d ? <>
      <p className="text-sm text-white">{d.simulated ? 'SIMULATED fixture · ' : ''}{d.overall_label} tone · {d.status}</p>
      <p className="my-2 text-xs text-muted">{d.scored_count}/{d.article_count} articles scored · {d.failed_count} unavailable · coverage {(d.coverage*100).toFixed(0)}%. Tone is separate from price direction.</p>
      {d.status === 'unavailable' ? <p role="status" className="my-4 text-muted">{d.reason || 'No scored news available'}</p> : <div className="my-4 grid grid-cols-3 gap-3">
        {['Positive','Neutral','Negative'].map((label,i) => <div key={label} className="rounded border border-navy-border p-3 text-center text-white"><p>{label}</p><p>{[d.bullish_pct,d.neutral_pct,d.bearish_pct][i]?.toFixed(1) ?? '—'}%</p></div>)}
      </div>}
      <p className="mb-4 text-xs text-muted">{d.aggregation} · {d.window} · retrieved {d.retrieved_at}</p>
      <div className="grid gap-3 md:grid-cols-2">{d.articles.map((a) => <ArticleCard key={a.id} article={a} />)}</div>
    </> : null}
  </section>
}
