import { motion } from 'framer-motion'

const MotionLine = motion.line

const CX = 120
const CY = 120
const R = 100
const NEEDLE = 78

/** Upper semicircle: θ π (left) → 0 (right), y flipped for screen */
function polar(r, theta) {
  return {
    x: CX + r * Math.cos(theta),
    y: CY - r * Math.sin(theta),
  }
}

function arcSegment(thetaStart, thetaEnd) {
  const p1 = polar(R, thetaStart)
  const p2 = polar(R, thetaEnd)
  return `M ${p1.x} ${p1.y} A ${R} ${R} 0 0 1 ${p2.x} ${p2.y}`
}

const PI = Math.PI
const T0 = PI
const T1 = PI - 0.33 * PI
const T2 = PI - 0.67 * PI
const T3 = 0

/**
 * @param {{ weighted_score: number, overall_label: string }} props
 */
export function SentimentMeter({ weighted_score, overall_label }) {
  const score = Number.isFinite(Number(weighted_score))
    ? Math.max(-1, Math.min(1, Number(weighted_score)))
    : 0

  const theta = (PI / 2) * (1 - score)
  const tip = polar(NEEDLE, theta)

  const labelColor =
    overall_label === 'Bullish'
      ? 'text-success'
      : overall_label === 'Bearish'
        ? 'text-danger'
        : 'text-muted'

  const scoreStr =
    (score >= 0 ? '+' : '') + (Number.isFinite(score) ? score.toFixed(2) : '0.00')

  return (
    <div className="flex h-[140px] w-[240px] shrink-0 flex-col items-center overflow-hidden">
      <svg width="240" height="96" viewBox="0 0 240 124" className="overflow-visible">
        <path
          d={arcSegment(T0, T1)}
          fill="none"
          stroke="#FC8181"
          strokeWidth={14}
          strokeLinecap="butt"
        />
        <path
          d={arcSegment(T1, T2)}
          fill="none"
          stroke="#8B949E"
          strokeWidth={14}
          strokeLinecap="butt"
        />
        <path
          d={arcSegment(T2, T3)}
          fill="none"
          stroke="#48BB78"
          strokeWidth={14}
          strokeLinecap="butt"
        />
        <MotionLine
          x1={CX}
          y1={CY}
          x2={tip.x}
          y2={tip.y}
          stroke="#E6EDF3"
          strokeWidth={2}
          strokeLinecap="round"
          initial={false}
          animate={{ x2: tip.x, y2: tip.y }}
          transition={{ type: 'spring', stiffness: 80, damping: 14 }}
        />
        <circle cx={CX} cy={CY} r={5} fill="#161B22" stroke="#00B4D8" strokeWidth={2} />
      </svg>
      <div className="mt-0.5 text-center leading-tight">
        <div className={`text-sm font-semibold ${labelColor}`}>{overall_label}</div>
        <div className="font-mono text-xs text-muted">{scoreStr}</div>
      </div>
    </div>
  )
}
