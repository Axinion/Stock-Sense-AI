import Skeleton from '../ui/Skeleton'
import SkeletonCard from '../ui/SkeletonCard'
import { useSentiment } from '../../hooks/useSentiment'
import { ArticleCard } from './ArticleCard'
import { SentimentBar } from './SentimentBar'
import { SentimentMeter } from './SentimentMeter'

/**
 * @param {{ ticker: string }} props
 */
export function SentimentPanel({ ticker }) {
  const { sentimentData, loading, error, refetch } = useSentiment(ticker)

  if (loading) {
    return (
      <section className="rounded-lg border border-navy-border bg-navy-card p-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
          <Skeleton width={180} height={24} rounded="md" />
          <Skeleton width={120} height={18} rounded="md" />
        </div>
        <div className="flex flex-col items-center gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex flex-col items-center gap-4">
            <Skeleton width={240} height={240} rounded="full" />
            <Skeleton className="max-w-[240px]" width="100%" height={32} rounded="md" />
          </div>
          <div className="grid w-full max-w-md flex-1 grid-cols-3 gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <SkeletonCard key={i} type="stat-box" />
            ))}
          </div>
        </div>
        <div className="my-6 h-px w-full bg-navy-border" />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonCard key={i} type="article-card" />
          ))}
        </div>
      </section>
    )
  }

  if (error) {
    return (
      <section className="rounded-lg border border-navy-border bg-navy-card p-6">
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <p className="text-danger">Could not load sentiment data</p>
          <p className="text-xs text-muted">{error}</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="rounded-md bg-teal px-4 py-2 text-sm font-medium text-navy hover:bg-teal-light"
          >
            Retry
          </button>
        </div>
      </section>
    )
  }

  if (!sentimentData) return null

  const {
    overall_label,
    weighted_score,
    bullish_pct,
    bearish_pct,
    neutral_pct,
    article_count,
    articles,
  } = sentimentData

  const list = Array.isArray(articles) ? articles : []
  const bullishCount = list.filter((a) => a.sentiment?.label === 'bullish').length
  const neutralCount = list.filter((a) => a.sentiment?.label === 'neutral').length
  const bearishCount = list.filter((a) => a.sentiment?.label === 'bearish').length

  return (
    <section className="rounded-lg border border-navy-border bg-navy-card p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-white">📰 News Sentiment</h2>
        <span className="text-sm text-muted">
          {article_count} articles analyzed
        </span>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex flex-col items-center gap-4 lg:items-start">
          <SentimentMeter
            weighted_score={weighted_score}
            overall_label={overall_label}
          />
          <SentimentBar
            bullish_pct={bullish_pct}
            neutral_pct={neutral_pct}
            bearish_pct={bearish_pct}
          />
        </div>

        <div className="grid flex-1 grid-cols-3 gap-3 lg:max-w-md">
          <div className="rounded-lg border border-navy-border bg-navy px-3 py-3 text-center">
            <div className="text-2xl font-semibold text-success">{bullishCount}</div>
            <div className="text-xs text-muted">Bullish</div>
            <div className="font-mono text-sm text-success">
              {(Number(bullish_pct) || 0).toFixed(0)}%
            </div>
          </div>
          <div className="rounded-lg border border-navy-border bg-navy px-3 py-3 text-center">
            <div className="text-2xl font-semibold text-muted">{neutralCount}</div>
            <div className="text-xs text-muted">Neutral</div>
            <div className="font-mono text-sm text-muted">
              {(Number(neutral_pct) || 0).toFixed(0)}%
            </div>
          </div>
          <div className="rounded-lg border border-navy-border bg-navy px-3 py-3 text-center">
            <div className="text-2xl font-semibold text-danger">{bearishCount}</div>
            <div className="text-xs text-muted">Bearish</div>
            <div className="font-mono text-sm text-danger">
              {(Number(bearish_pct) || 0).toFixed(0)}%
            </div>
          </div>
        </div>
      </div>

      <div className="my-6 h-px w-full bg-navy-border" />

      <div className="max-h-[720px] overflow-y-auto pr-1">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {list.map((a, idx) => (
            <ArticleCard key={a.url || idx} article={a} />
          ))}
        </div>
      </div>
    </section>
  )
}
