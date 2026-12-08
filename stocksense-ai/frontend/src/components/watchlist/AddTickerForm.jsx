import { motion } from 'framer-motion'
import { useState } from 'react'

const MotionDiv = motion.div

const TICKER_RE = /^(?:[A-Z][A-Z0-9]{0,9}(?:[.-][A-Z0-9]{1,5})?|\^[A-Z]{1,8})$/

/**
 * @param {{
 *   addTicker: (t: string) => Promise<{ success: boolean, message?: string }>,
 *   adding: boolean,
 *   onAdded?: (ticker: string) => void,
 * }} props
 */
export function AddTickerForm({ addTicker, adding, onAdded }) {
  const [value, setValue] = useState('')
  const [localError, setLocalError] = useState('')
  const [shake, setShake] = useState(0)

  const submit = async () => {
    setLocalError('')
    const t = value.trim().toUpperCase()
    if (!TICKER_RE.test(t)) {
      setLocalError('Invalid ticker format')
      setShake((k) => k + 1)
      return
    }
    const res = await addTicker(t)
    if (res.success) {
      setValue('')
      onAdded?.(t)
    } else if (res.message) {
      setLocalError(res.message)
    }
  }

  return (
    <div className="max-w-xl">
      <div className="flex flex-wrap gap-2">
        <MotionDiv
          key={shake}
          animate={shake ? { x: [0, -10, 10, -10, 10, 0] } : {}}
          transition={{ duration: 0.45 }}
          className="flex-1 min-w-[200px]"
        >
          <input
            type="text"
            value={value}
            disabled={adding}
            onChange={(e) => setValue(e.target.value.toUpperCase())}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            placeholder="Add ticker..."
            className="h-9 w-full rounded-md border border-navy-border bg-navy px-3 text-sm text-white placeholder:text-muted outline-none ring-teal focus:border-teal focus:ring-2 focus:ring-teal/40 disabled:opacity-50"
            aria-label="Add ticker"
          />
        </MotionDiv>
        <button
          type="button"
          disabled={adding}
          onClick={submit}
          className="h-9 rounded-lg bg-teal px-4 text-sm font-medium text-navy hover:bg-teal-light disabled:opacity-50"
        >
          {adding ? 'Adding…' : 'Add'}
        </button>
      </div>
      {localError ? (
        <p className="mt-2 text-sm text-danger">{localError}</p>
      ) : null}
    </div>
  )
}
