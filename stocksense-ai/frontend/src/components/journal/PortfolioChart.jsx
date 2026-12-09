import { useEffect, useMemo, useState } from 'react'
import axios from '../../api/client'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import Skeleton from '../ui/Skeleton'

const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})

const moneyPrecise = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const monthFmt = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  year: '2-digit',
})

function fmtMonth(dateStr) {
  const d = new Date(`${dateStr}T12:00:00`)
  if (Number.isNaN(d.getTime())) return dateStr
  return monthFmt.format(d).replace(' ', " '")
}

function fmtDateLong(dateStr) {
  const d = new Date(`${dateStr}T12:00:00`)
  if (Number.isNaN(d.getTime())) return dateStr
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null
  const row = payload[0]?.payload
  if (!row) return null
  if (row.value == null) return <p>Valuation unavailable</p>
  const value = Number(row.value)
  const invested = Number(row.invested || 0)
  const pnl = value - invested
  const pct = invested > 0 ? (pnl / invested) * 100 : 0
  const color = pnl > 0 ? '#48BB78' : pnl < 0 ? '#FC8181' : '#8B949E'
  return (
    <div className="rounded-none border px-3 py-2 text-xs shadow-lg" style={{ background: '#161B22', borderColor: '#00B4D8' }}>
      <div className="mb-1 text-muted">{fmtDateLong(label)}</div>
      <div className="text-white">Portfolio: {moneyPrecise.format(value)}</div>
      <div className="text-white">Invested: {moneyPrecise.format(invested)}</div>
      <div style={{ color }}>
        P&amp;L: {pnl >= 0 ? '+' : ''}
        {moneyPrecise.format(pnl)} ({pct >= 0 ? '+' : ''}
        {pct.toFixed(2)}%)
      </div>
    </div>
  )
}

export default function PortfolioChart({ refreshKey = 0 }) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [history, setHistory] = useState([])

  useEffect(() => {
    let cancelled = false
    async function run() {
      setLoading(true)
      setError(null)
      try {
        const { data } = await axios.get('/api/journal/portfolio/history')
        if (cancelled) return
        setHistory(Array.isArray(data?.history) ? data.history : [])
      } catch {
        if (cancelled) return
        setError('Could not load portfolio history')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [refreshKey])

  const hasEnoughPoints = useMemo(() => {
    const uniqueDates = new Set(history.map((h) => h.date))
    return uniqueDates.size >= 2
  }, [history])

  if (loading) {
    return (
      <div className="flex h-[220px] w-full flex-col rounded-xl border border-navy-border bg-navy-card p-3">
        <Skeleton className="min-h-0 flex-1" width="100%" height="100%" rounded="lg" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="h-[220px] rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
        {error}
      </div>
    )
  }

  if (history.length === 0) {
    return (
      <div className="h-[220px] rounded-xl border border-dashed border-navy-border bg-navy-card/50 px-4 py-8 text-center text-muted">
        Log trades to see position values (USD; not time-weighted returns)
      </div>
    )
  }

  if (!hasEnoughPoints) {
    return (
      <div className="h-[220px] rounded-xl border border-dashed border-navy-border bg-navy-card/50 px-4 py-8 text-center text-muted">
        Add more trades to see portfolio chart
      </div>
    )
  }

  return (
    <div className="h-[220px] w-full rounded-xl border border-navy-border bg-navy-card p-3">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={history} margin={{ left: 6, right: 10, top: 10, bottom: 4 }}>
          <defs>
            <linearGradient id="portfolioFill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#00B4D8" stopOpacity={0.2} />
              <stop offset="100%" stopColor="#00B4D8" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#21262D" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="date" tickFormatter={fmtMonth} tick={{ fill: '#8B949E', fontSize: 11 }} axisLine={{ stroke: '#21262D' }} tickLine={false} />
          <YAxis tickFormatter={(v) => money.format(Number(v || 0))} tick={{ fill: '#8B949E', fontSize: 11 }} axisLine={{ stroke: '#21262D' }} tickLine={false} width={72} />
          <Tooltip content={<CustomTooltip />} />
          <Area type="monotone" dataKey="value" stroke="#00B4D8" strokeWidth={2} fill="url(#portfolioFill)" name="Portfolio Value" />
          <Line type="monotone" dataKey="invested" stroke="#FFFFFF" strokeDasharray="5 4" strokeWidth={1.5} dot={false} name="Amount Invested" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
