import { useEffect, useState } from 'react'
import Skeleton from '../ui/Skeleton'

const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export default function StatsBar({ stats, loading }) {
  const vol = stats?.total_volume_traded != null ? Number(stats.total_volume_traded) : 0
  const [aTrades, setATrades] = useState(0)
  const [aBuys, setABuys] = useState(0)
  const [aSells, setASells] = useState(0)
  const [aTickers, setATickers] = useState(0)
  const [aVol, setAVol] = useState(0)

  useEffect(() => {
    if (!stats) return undefined
    const targets = {
      trades: Number(stats.total_trades ?? 0),
      buys: Number(stats.total_buy_trades ?? 0),
      sells: Number(stats.total_sell_trades ?? 0),
      tickers: Number(stats.unique_tickers ?? 0),
      vol: Number(vol || 0),
    }
    let raf = 0
    let start = 0
    const duration = 650
    const tick = (ts) => {
      if (!start) start = ts
      const p = Math.min(1, (ts - start) / duration)
      const eased = 1 - (1 - p) ** 3
      setATrades(Math.round(targets.trades * eased))
      setABuys(Math.round(targets.buys * eased))
      setASells(Math.round(targets.sells * eased))
      setATickers(Math.round(targets.tickers * eased))
      setAVol(targets.vol * eased)
      if (p < 1) raf = window.requestAnimationFrame(tick)
    }
    raf = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(raf)
  }, [
    stats?.total_trades,
    stats?.total_buy_trades,
    stats?.total_sell_trades,
    stats?.unique_tickers,
    vol,
    stats,
  ])

  if (loading || !stats) {
    return (
      <div className="mb-6 flex w-full flex-wrap items-center gap-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} width={140} height={36} rounded="full" />
        ))}
      </div>
    )
  }

  const pills = [
    `📊 ${aTrades} Trades`,
    `🛒 ${aBuys} Buys`,
    `💸 ${aSells} Sells`,
    `🏷️ ${aTickers} Tickers`,
    `💰 ${money.format(aVol)} Volume traded`,
  ]

  return (
    <div className="mb-6 overflow-x-auto pb-1">
      <div className="flex w-max min-w-full items-center gap-2 text-xs text-muted">
        {pills.map((p) => (
          <span
            key={p}
            className="whitespace-nowrap rounded-full border border-navy-border bg-navy-card/80 px-3 py-1.5"
          >
            {p}
          </span>
        ))}
      </div>
    </div>
  )
}
