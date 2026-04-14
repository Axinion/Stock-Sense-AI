import { motion } from 'framer-motion'
import { XMarkIcon } from '@heroicons/react/20/solid'
import { useNavigate } from 'react-router-dom'
import { useStockStore } from '../../store/useStockStore'
import { SparkLine } from './SparkLine'

const MotionDiv = motion.div

function dirIcon(d) {
  if (d === 'up') return '▲'
  if (d === 'down') return '▼'
  return '→'
}

function priceColor(d) {
  if (d === 'up') return 'text-success'
  if (d === 'down') return 'text-danger'
  return 'text-white'
}

/**
 * @param {{
 *   ticker: string,
 *   price: number | null,
 *   change_pct: number | null,
 *   direction: string,
 *   onRemove: (ticker: string) => void,
 *   sparkDelayMs?: number,
 *   flash?: boolean,
 * }} props
 */
export function WatchlistCard({
  ticker,
  price,
  change_pct,
  direction,
  onRemove,
  sparkDelayMs = 0,
  flash = false,
}) {
  const navigate = useNavigate()
  const setActiveTicker = useStockStore((s) => s.setActiveTicker)
  const setHasSelectedStock = useStockStore((s) => s.setHasSelectedStock)

  const pct =
    change_pct != null && Number.isFinite(Number(change_pct))
      ? Number(change_pct)
      : null
  const pctStr = pct == null ? '—' : `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`

  const onCardClick = (e) => {
    if (e.target.closest('[data-remove]')) return
    setActiveTicker(ticker)
    setHasSelectedStock(true)
    navigate('/chart')
  }

  return (
    <MotionDiv
      layout
      initial={{ opacity: 0, y: 20 }}
      animate={{
        opacity: 1,
        y: 0,
        boxShadow: flash
          ? '0 0 0 2px rgba(72, 187, 120, 0.5)'
          : '0 0 0 0 rgba(0,0,0,0)',
      }}
      exit={{ opacity: 0, y: -10, transition: { duration: 0.3 } }}
      transition={{ layout: { type: 'spring', stiffness: 400, damping: 30 } }}
      whileHover={{ y: -4, scale: 1.01 }}
      whileTap={{ scale: 0.99 }}
      className="group glass-card relative flex h-[140px] cursor-pointer flex-col rounded-xl border border-navy-border p-4 shadow-none transition-[border-color,box-shadow] hover:border-teal hover:shadow-[0_0_12px_rgba(0,180,216,0.25)]"
      onClick={onCardClick}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-mono text-xl font-bold text-white">{ticker}</span>
        <button
          type="button"
          data-remove
          className="rounded p-0.5 text-muted opacity-0 transition-opacity hover:bg-navy-border hover:text-white group-hover:opacity-100"
          aria-label={`Remove ${ticker}`}
          onClick={(e) => {
            e.stopPropagation()
            onRemove(ticker)
          }}
        >
          <XMarkIcon className="h-5 w-5" />
        </button>
      </div>

      <div className="mt-1 flex flex-1 flex-col justify-center gap-1">
        <div className="flex items-center gap-2">
          <span className={`text-2xl font-mono font-semibold ${priceColor(direction)}`}>
            {price != null && Number.isFinite(Number(price))
              ? Number(price).toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })
              : '—'}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
              direction === 'up'
                ? 'bg-success/20 text-success'
                : direction === 'down'
                  ? 'bg-danger/20 text-danger'
                  : 'bg-navy-border text-muted'
            }`}
          >
            {pctStr}
          </span>
          <span className={`text-sm ${priceColor(direction)}`} aria-hidden>
            {dirIcon(direction)}
          </span>
        </div>
        <SparkLine ticker={ticker} delayMs={sparkDelayMs} />
      </div>
    </MotionDiv>
  )
}
