import { motion } from 'framer-motion'

const MotionDiv = motion.div

/**
 * @param {{ bullish_pct: number, neutral_pct: number, bearish_pct: number }} props
 */
export function SentimentBar({ bullish_pct, neutral_pct, bearish_pct }) {
  const b = Math.max(0, Number(bullish_pct) || 0)
  const n = Math.max(0, Number(neutral_pct) || 0)
  const be = Math.max(0, Number(bearish_pct) || 0)

  return (
    <div className="w-full max-w-[240px]">
      <div className="flex h-8 w-full overflow-hidden rounded-md border border-navy-border">
        <MotionDiv
          className="h-full shrink-0 bg-success"
          initial={{ width: 0 }}
          animate={{ width: `${b}%` }}
          transition={{ type: 'spring', stiffness: 90, damping: 18, mass: 0.8 }}
        />
        <MotionDiv
          className="h-full shrink-0 bg-muted"
          initial={{ width: 0 }}
          animate={{ width: `${n}%` }}
          transition={{ type: 'spring', stiffness: 90, damping: 18, mass: 0.8, delay: 0.05 }}
        />
        <MotionDiv
          className="h-full shrink-0 bg-danger"
          initial={{ width: 0 }}
          animate={{ width: `${be}%` }}
          transition={{ type: 'spring', stiffness: 90, damping: 18, mass: 0.8, delay: 0.1 }}
        />
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1 text-center text-[11px] leading-tight">
        <div className="text-success">Bullish {b.toFixed(0)}%</div>
        <div className="text-muted">Neutral {n.toFixed(0)}%</div>
        <div className="text-danger">Bearish {be.toFixed(0)}%</div>
      </div>
    </div>
  )
}
