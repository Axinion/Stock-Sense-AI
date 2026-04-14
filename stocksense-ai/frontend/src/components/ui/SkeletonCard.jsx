import Skeleton from './Skeleton'

function StockHeaderSkeleton() {
  return (
    <div className="flex flex-wrap items-stretch gap-4 border-b border-navy-border pb-4">
      <div className="flex min-w-0 flex-1 items-end gap-4">
        <Skeleton width={40} height={40} rounded="full" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton width={200} height={28} rounded="md" />
          <Skeleton width={120} height={18} rounded="md" />
        </div>
      </div>
      <div className="flex flex-col items-end gap-2 sm:items-end">
        <Skeleton width={140} height={100} rounded="lg" />
        <Skeleton width={100} height={14} rounded="md" />
      </div>
    </div>
  )
}

function WatchlistMiniSkeleton() {
  return (
    <div className="flex h-20 w-[160px] shrink-0 flex-col justify-between rounded-lg border border-navy-border bg-navy-card p-2">
      <Skeleton width={56} height={14} rounded="md" />
      <Skeleton width="70%" height={20} rounded="md" />
      <Skeleton width={64} height={18} rounded="full" />
    </div>
  )
}

function WatchlistCardSkeleton() {
  return (
    <div className="flex h-[140px] flex-col rounded-xl border border-navy-border bg-navy-card p-4">
      <div className="flex justify-between gap-2">
        <Skeleton width={80} height={22} rounded="md" />
        <Skeleton width={24} height={24} rounded="md" />
      </div>
      <Skeleton className="mt-3" width="60%" height={28} rounded="md" />
      <Skeleton className="mt-auto" width={72} height={22} rounded="full" />
    </div>
  )
}

function ArticleCardSkeleton() {
  return (
    <div className="w-full rounded-lg border border-navy-border bg-navy-card p-3">
      <div className="flex justify-between gap-2">
        <Skeleton width="40%" height={12} rounded="md" />
        <Skeleton width={48} height={12} rounded="md" />
      </div>
      <Skeleton className="mt-2" width="100%" height={16} rounded="md" />
      <Skeleton className="mt-1" width="85%" height={16} rounded="md" />
      <div className="mt-3 flex items-center gap-2">
        <Skeleton width={72} height={22} rounded="full" />
        <Skeleton width={36} height={12} rounded="md" />
      </div>
    </div>
  )
}

function PositionCardSkeleton() {
  return (
    <div className="rounded-xl border border-navy-border bg-navy-card p-4">
      <div className="flex justify-between gap-2">
        <Skeleton width={72} height={24} rounded="md" />
        <Skeleton width={56} height={20} rounded="full" />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Skeleton width="100%" height={14} rounded="md" />
        <Skeleton width="100%" height={14} rounded="md" />
        <Skeleton width="100%" height={14} rounded="md" />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Skeleton width="100%" height={14} rounded="md" />
        <Skeleton width="100%" height={14} rounded="md" />
      </div>
      <Skeleton className="mt-4" width="55%" height={28} rounded="md" />
      <Skeleton className="mt-2 w-full" height={6} rounded="lg" />
    </div>
  )
}

const CHART_BAR_HEIGHTS = [62, 45, 78, 34, 88, 52, 71, 40, 95, 58, 66, 49]

function ChartSkeleton() {
  return (
    <div className="w-full overflow-hidden rounded-lg border border-navy-border bg-navy-card">
      <div className="flex h-[380px] w-full items-end justify-between gap-1 px-3 pb-4 pt-6">
        {CHART_BAR_HEIGHTS.map((h, i) => (
          <Skeleton
            key={i}
            className="flex-1"
            width="100%"
            height={`${h}px`}
            rounded="sm"
          />
        ))}
      </div>
    </div>
  )
}

function StatBoxSkeleton() {
  return (
    <div className="h-[70px] w-[100px] shrink-0 rounded-lg border border-navy-border bg-navy-card p-2">
      <Skeleton width="70%" height={10} rounded="sm" />
      <Skeleton className="mt-2" width="85%" height={18} rounded="md" />
    </div>
  )
}

/**
 * @param {{ type: 'stock-header' | 'watchlist-card' | 'watchlist-mini' | 'article-card' | 'position-card' | 'chart' | 'stat-box' }} props
 */
export default function SkeletonCard({ type }) {
  switch (type) {
    case 'stock-header':
      return <StockHeaderSkeleton />
    case 'watchlist-mini':
      return <WatchlistMiniSkeleton />
    case 'watchlist-card':
      return <WatchlistCardSkeleton />
    case 'article-card':
      return <ArticleCardSkeleton />
    case 'position-card':
      return <PositionCardSkeleton />
    case 'chart':
      return <ChartSkeleton />
    case 'stat-box':
      return <StatBoxSkeleton />
    default:
      return null
  }
}
