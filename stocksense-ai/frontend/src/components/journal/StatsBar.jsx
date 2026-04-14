import Skeleton from '../ui/Skeleton'

const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export default function StatsBar({ stats, loading }) {
  if (loading || !stats) {
    return (
      <div className="mb-6 flex w-full flex-wrap items-center gap-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} width={140} height={36} rounded="full" />
        ))}
      </div>
    )
  }

  const vol = stats.total_volume_traded != null ? Number(stats.total_volume_traded) : 0

  const pills = [
    `📊 ${stats.total_trades ?? 0} Trades`,
    `🛒 ${stats.total_buy_trades ?? 0} Buys`,
    `💸 ${stats.total_sell_trades ?? 0} Sells`,
    `🏷️ ${stats.unique_tickers ?? 0} Tickers`,
    `💰 ${money.format(vol)} Volume traded`,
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
