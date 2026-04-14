import { ChevronDownIcon, ChevronUpIcon } from '@heroicons/react/24/outline'
import { useState } from 'react'

function formatShortDate(iso) {
  if (!iso) return '—'
  try {
    const d = new Date(iso)
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  } catch {
    return '—'
  }
}

/**
 * @param {{
 *   metadata: {
 *     ticker?: string,
 *     trained_at?: string,
 *     accuracy?: number,
 *     train_samples?: number,
 *     test_samples?: number,
 *     features_used?: number,
 *   } | null,
 *   onRetrain: () => void,
 *   retrainDisabled?: boolean,
 * }} props
 */
export function ModelCard({ metadata, onRetrain, retrainDisabled }) {
  const [open, setOpen] = useState(false)
  if (!metadata?.ticker) return null

  const acc =
    metadata.accuracy != null
      ? `${(Number(metadata.accuracy) * 100).toFixed(1)}%`
      : '—'
  const totalSamples =
    (metadata.train_samples ?? 0) + (metadata.test_samples ?? 0)
  const samples = totalSamples > 0 ? totalSamples : '—'

  return (
    <div className="rounded-lg border border-navy-border bg-navy-card/80 text-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left text-muted hover:text-white"
      >
        <span>
          <span className="font-mono text-white">{metadata.ticker}</span>
          <span className="mx-1.5 text-navy-border">·</span>
          <span>acc {acc}</span>
        </span>
        {open ? (
          <ChevronUpIcon className="h-4 w-4 shrink-0" />
        ) : (
          <ChevronDownIcon className="h-4 w-4 shrink-0" />
        )}
      </button>
      {open ? (
        <div className="space-y-2 border-t border-navy-border px-2.5 py-2 text-muted">
          <div>Trained: {formatShortDate(metadata.trained_at)}</div>
          <div>Samples: {samples}</div>
          {metadata.features_used != null ? (
            <div>Features: {metadata.features_used}</div>
          ) : null}
          <button
            type="button"
            disabled={retrainDisabled}
            onClick={(e) => {
              e.stopPropagation()
              onRetrain()
            }}
            className="mt-1 w-full rounded-md border border-teal/50 py-1 text-teal hover:bg-teal/10 disabled:opacity-40"
          >
            Retrain
          </button>
        </div>
      ) : null}
    </div>
  )
}
