import { motion } from 'framer-motion'

const MotionArticle = motion.article
import { formatRelativeTime } from '../../utils/time'

/**
 * @param {{ article: {
 *   title: string,
 *   source: string,
 *   published_at: string,
 *   url: string,
 *   sentiment?: { label: string, score: number }
 * }}} props
 */
export function ArticleCard({ article }) {
  const label = article?.sentiment?.label || 'neutral'
  const score = article?.sentiment?.score
  const pct =
    score != null && Number.isFinite(Number(score))
      ? `${Math.round(Number(score) * 100)}%`
      : ''

  const badge =
    label === 'bullish'
      ? {
          wrap: 'bg-success/20 text-success',
          text: '↑ Bullish',
        }
      : label === 'bearish'
        ? {
            wrap: 'bg-danger/20 text-danger',
            text: '↓ Bearish',
          }
        : {
            wrap: 'bg-muted/30 text-muted',
            text: '→ Neutral',
          }

  return (
    <MotionArticle
      className="rounded-lg border border-navy-border bg-navy-card p-3 transition-colors hover:border-teal"
      whileHover={{ scale: 1.01 }}
      transition={{ type: 'tween', duration: 0.15 }}
    >
      <div className="flex items-start justify-between gap-2 text-xs text-muted">
        <span className="truncate">{article?.source || '—'}</span>
        <span className="shrink-0">{formatRelativeTime(article?.published_at)}</span>
      </div>
      <h3 className="mt-2 line-clamp-2 text-sm font-medium text-white">
        {article?.title || 'Untitled'}
      </h3>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`rounded px-2 py-0.5 text-xs font-medium ${badge.wrap}`}
          >
            {badge.text}
          </span>
          {pct ? <span className="text-xs text-muted">{pct}</span> : null}
        </div>
        <a
          href={article?.url || '#'}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-medium text-teal hover:text-teal-light"
        >
          Read more →
        </a>
      </div>
    </MotionArticle>
  )
}
