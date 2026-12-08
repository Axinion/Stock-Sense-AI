import axios from '../../api/client'
import { useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, ResponsiveContainer, YAxis } from 'recharts'
import Skeleton from '../ui/Skeleton'

/**
 * @param {{ ticker: string, direction?: string, delayMs?: number }} props
 */
export function SparkLine({ ticker, delayMs = 0 }) {
  const [series, setSeries] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const sym = String(ticker || '').trim().toUpperCase()
    if (!sym) {
      setSeries([])
      setLoading(false)
      return
    }

    let cancelled = false
    const t = window.setTimeout(async () => {
      try {
        const { data } = await axios.get(
          `/api/stocks/history/${encodeURIComponent(sym)}?period=1mo&interval=1d`,
        )
        if (cancelled) return
        const rows = Array.isArray(data) ? data : []
        const closes = rows
          .map((c, i) => ({
            i,
            c: c.close != null ? Number(c.close) : null,
          }))
          .filter((x) => x.c != null && !Number.isNaN(x.c))
        setSeries(closes.map((x) => ({ i: x.i, v: x.c })))
      } catch {
        if (!cancelled) setSeries([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }, delayMs)

    return () => {
      cancelled = true
      window.clearTimeout(t)
    }
  }, [ticker, delayMs])

  const color = useMemo(() => {
    if (series.length < 2) return '#8B949E'
    const a = series[0].v
    const b = series[series.length - 1].v
    if (b > a) return '#48BB78'
    if (b < a) return '#FC8181'
    return '#8B949E'
  }, [series])

  if (loading) {
    return <Skeleton className="w-full" height={40} rounded="md" />
  }

  if (!series.length) {
    return <div className="h-10 w-full rounded bg-navy-border/30" />
  }

  const id = `spark-${ticker}`

  return (
    <div className="h-10 w-full">
      <ResponsiveContainer width="100%" height={40}>
        <AreaChart data={series} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.1} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <YAxis hide domain={['dataMin', 'dataMax']} />
          <Area
            type="monotone"
            dataKey="v"
            stroke={color}
            strokeWidth={1.5}
            fill={`url(#${id})`}
            isAnimationActive={false}
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
