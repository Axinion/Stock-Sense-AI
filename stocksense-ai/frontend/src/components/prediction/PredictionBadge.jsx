import {
  ArrowLongDownIcon,
  ArrowLongRightIcon,
  ArrowLongUpIcon,
} from '@heroicons/react/24/solid'
import { motion as M } from 'framer-motion'
import { useEffect, useMemo, useState } from 'react'
import EmptyState from '../ui/EmptyState'
import Skeleton from '../ui/Skeleton'
import { usePrediction } from '../../hooks/usePrediction'
import { ModelCard } from './ModelCard'

const STEPS = [
  { t: 0, label: '⏳ Fetching 5 years of data...' },
  { t: 10_000, label: '⚙️ Engineering 28 features...' },
  { t: 20_000, label: '🧠 Training XGBoost classifier...' },
  { t: 28_000, label: '✅ Complete!' },
]

function trainedShortLabel(iso) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    })
  } catch {
    return '—'
  }
}

/**
 * @param {{ ticker: string }} props
 */
export function PredictionBadge({ ticker }) {
  const {
    prediction,
    loading,
    error,
    notTrained,
    retrain,
    trainingStatus,
  } = usePrediction(ticker)

  const [displayConf, setDisplayConf] = useState(0)
  const [trainStep, setTrainStep] = useState(0)

  const targetPct = useMemo(() => {
    if (!prediction?.confidence) return 0
    return Math.min(100, Math.round(Number(prediction.confidence) * 100))
  }, [prediction])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset animation baseline when prediction changes
    setDisplayConf(0)
    if (!prediction || targetPct <= 0) return undefined
    let v = 0
    const id = window.setInterval(() => {
      v = Math.min(targetPct, v + 2)
      setDisplayConf(v)
      if (v >= targetPct) window.clearInterval(id)
    }, 20)
    return () => window.clearInterval(id)
  }, [prediction, targetPct])

  useEffect(() => {
    if (trainingStatus !== 'training') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset training UI when not training
      setTrainStep(0)
      return undefined
    }
    setTrainStep(0)
    const timers = STEPS.slice(1).map((s, i) =>
      window.setTimeout(() => setTrainStep(i + 1), s.t),
    )
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, [trainingStatus, ticker])

  const probs = prediction?.probabilities
  const { wUp, wMid, wDown } = useMemo(() => {
    if (!probs) return { wUp: 33.33, wMid: 33.34, wDown: 33.33 }
    const u = Number(probs.up) || 0
    const m = Number(probs.sideways) || 0
    const d = Number(probs.down) || 0
    const sum = u + m + d || 1
    const pu = (u / sum) * 100
    const pm = (m / sum) * 100
    const pd = (d / sum) * 100
    const fix = 100 - pu - pm
    return { wUp: pu, wMid: pm, wDown: Math.max(0, pd + fix) }
  }, [probs])

  const pred = prediction?.prediction
  const isUp = pred === 'UP'
  const isDown = pred === 'DOWN'

  const meta = prediction
    ? {
        ticker: prediction.ticker,
        trained_at: prediction.model_trained_at,
        accuracy: prediction.model_accuracy,
        train_samples: prediction.train_samples,
        test_samples: prediction.test_samples,
        features_used: prediction.features_used,
      }
    : null

  const accStr =
    prediction?.model_accuracy != null
      ? `${(Number(prediction.model_accuracy) * 100).toFixed(1)}%`
      : '—'

  const trainingBusy = trainingStatus === 'training'

  return (
    <M.div
      initial={{ scale: 0.9, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 24 }}
      className="w-full max-w-[280px] rounded-xl border border-navy-border bg-[#161B22] p-3 shadow-lg"
    >
      {loading && !notTrained && !prediction ? (
        <div className="space-y-2 py-4">
          <Skeleton width="75%" height={12} rounded="md" />
          <Skeleton height={64} rounded="lg" />
          <Skeleton width="100%" height={8} rounded="md" />
        </div>
      ) : null}

      {notTrained && !trainingBusy ? (
        <div className="py-1">
          <EmptyState
            icon="🔮"
            title="No model trained"
            subtitle={`Train an XGBoost classifier for ${String(ticker || '').toUpperCase()} to see next-session direction.`}
            actionLabel="Train Model"
            onAction={() => retrain('5y')}
          />
          {error ? <p className="mt-2 text-center text-xs text-danger">{error}</p> : null}
        </div>
      ) : null}

      {trainingBusy ? (
        <div className="py-2 text-center">
          <div className="flex justify-center gap-1.5">
            {[0, 1, 2].map((i) => (
              <M.span
                key={i}
                className="h-2 w-2 rounded-full bg-teal"
                animate={{ opacity: [0.35, 1, 0.35] }}
                transition={{
                  duration: 1.2,
                  repeat: Infinity,
                  delay: i * 0.2,
                }}
              />
            ))}
          </div>
          <p className="mt-3 text-sm font-medium text-white">
            Training model for{' '}
            <span className="font-mono">{String(ticker || '').toUpperCase()}</span>
            ...
          </p>
          <p className="mt-1 text-xs text-muted">
            This takes ~30 seconds. Checking every 3s...
          </p>
          <p className="mt-4 min-h-[40px] text-xs text-teal/90">
            {STEPS[trainStep]?.label}
          </p>
        </div>
      ) : null}

      {prediction && !trainingBusy ? (
        <>
          <div className="mb-3 flex items-center justify-between text-[10px] text-muted">
            <span>🔮 Price Prediction</span>
            <span>Next Session</span>
          </div>

          <div className="flex flex-col items-center py-2">
            <M.div
              animate={
                isUp
                  ? { y: [0, -6, 0] }
                  : isDown
                    ? { y: [0, 6, 0] }
                    : { opacity: [1, 0.5, 1] }
              }
              transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
              className="mb-2"
            >
              {isUp ? (
                <ArrowLongUpIcon className="h-14 w-14 text-success" />
              ) : isDown ? (
                <ArrowLongDownIcon className="h-14 w-14 text-danger" />
              ) : (
                <ArrowLongRightIcon
                  className="h-14 w-14"
                  style={{ color: '#F6AD55' }}
                />
              )}
            </M.div>
            <div
              className={`font-mono text-[32px] font-bold ${
                isUp ? 'text-success' : isDown ? 'text-danger' : ''
              }`}
              style={!isUp && !isDown ? { color: '#F6AD55' } : undefined}
            >
              {pred}
            </div>
            <div className="mt-1 text-base text-white">
              {displayConf}% confidence
            </div>
          </div>

          <div className="mb-1 overflow-hidden rounded-md">
            <div className="flex h-3 w-full overflow-hidden rounded-md">
              <M.div
                className="h-full bg-success"
                initial={{ width: 0 }}
                animate={{ width: `${wUp}%` }}
                transition={{ type: 'spring', stiffness: 120, damping: 18 }}
              />
              <M.div
                className="h-full"
                style={{ backgroundColor: '#F6AD55' }}
                initial={{ width: 0 }}
                animate={{ width: `${wMid}%` }}
                transition={{ type: 'spring', stiffness: 120, damping: 18 }}
              />
              <M.div
                className="h-full bg-danger"
                initial={{ width: 0 }}
                animate={{ width: `${wDown}%` }}
                transition={{ type: 'spring', stiffness: 120, damping: 18 }}
              />
            </div>
          </div>
          <div className="mb-3 flex justify-between text-[10px] text-muted">
            <span>
              Up {(probs ? Number(probs.up) * 100 : 0).toFixed(0)}%
            </span>
            <span>
              Flat {(probs ? Number(probs.sideways) * 100 : 0).toFixed(0)}%
            </span>
            <span>
              Down {(probs ? Number(probs.down) * 100 : 0).toFixed(0)}%
            </span>
          </div>

          <div className="flex items-center justify-between text-[10px] text-muted">
            <span>Model accuracy: {accStr}</span>
            <span>Trained: {trainedShortLabel(prediction.model_trained_at)}</span>
          </div>

          {error && !notTrained ? (
            <p className="mt-2 text-center text-[10px] text-danger">{error}</p>
          ) : null}

          <div className="mt-2">
            <ModelCard
              metadata={meta}
              onRetrain={() => retrain('5y')}
              retrainDisabled={trainingBusy}
            />
          </div>
          {trainingStatus === 'failed' ? (
            <p className="mt-2 text-center text-[10px] text-danger">
              Latest training run failed.
            </p>
          ) : null}
        </>
      ) : null}
    </M.div>
  )
}
