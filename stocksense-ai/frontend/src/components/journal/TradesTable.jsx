import { useMemo, useState } from 'react'
import { TrashIcon } from '@heroicons/react/24/outline'
import EmptyState from '../ui/EmptyState'
import Skeleton from '../ui/Skeleton'

const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
})

const dateFmt = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(`${iso}T12:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return dateFmt.format(d)
}

export default function TradesTable({ trades, onDelete, onEdit, loading, onEmptyLogTrade }) {
  const [tickerFilter, setTickerFilter] = useState('')
  const [actionFilter, setActionFilter] = useState('all')
  const [sort, setSort] = useState('date-desc')
  const [page, setPage] = useState(0)
  const [confirmId, setConfirmId] = useState(null)
  const pageSize = 20

  const filtered = useMemo(() => {
    let list = Array.isArray(trades) ? [...trades] : []
    const tf = tickerFilter.trim().toUpperCase()
    if (tf) list = list.filter((t) => String(t.ticker).toUpperCase().includes(tf))
    if (actionFilter === 'BUY') list = list.filter((t) => t.action === 'BUY')
    if (actionFilter === 'SELL') list = list.filter((t) => t.action === 'SELL')

    list.sort((a, b) => {
      if (sort === 'date-desc') {
        const cmp = String(b.date).localeCompare(String(a.date))
        return cmp !== 0 ? cmp : Number(b.id) - Number(a.id)
      }
      if (sort === 'date-asc') {
        const cmp = String(a.date).localeCompare(String(b.date))
        return cmp !== 0 ? cmp : Number(a.id) - Number(b.id)
      }
      const ta = Number(a.total_cost) || 0
      const tb = Number(b.total_cost) || 0
      return tb - ta
    })
    return list
  }, [trades, tickerFilter, actionFilter, sort])

  const totalRows = filtered.length
  const pageCount = Math.max(1, Math.ceil(totalRows / pageSize))
  const safePage = Math.min(page, pageCount - 1)
  const pageSlice = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize)
  const start = totalRows === 0 ? 0 : safePage * pageSize + 1
  const end = Math.min(totalRows, (safePage + 1) * pageSize)

  const handleDeleteClick = (id) => {
    if (confirmId === id) {
      onDelete(id)
      setConfirmId(null)
      return
    }
    setConfirmId(id)
    window.setTimeout(() => {
      setConfirmId((c) => (c === id ? null : c))
    }, 2000)
  }

  if (loading) {
    return (
      <div className="min-h-[300px] rounded-xl border border-navy-border bg-navy-card">
        <div className="flex flex-wrap items-center gap-3 border-b border-navy-border px-4 py-3">
          <Skeleton width={160} height={36} rounded="lg" />
          <Skeleton width={180} height={32} rounded="full" />
          <Skeleton width={120} height={32} rounded="lg" />
        </div>
        <div className="px-4 py-3">
          <div className="mb-3 flex gap-4 border-b border-navy-border/60 pb-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} width={i === 0 ? 72 : 56} height={12} rounded="md" />
            ))}
          </div>
          <div className="space-y-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} height={40} rounded="md" />
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-navy-border bg-navy-card">
      <div className="flex flex-wrap items-center gap-3 border-b border-navy-border px-4 py-3">
        <input
          type="search"
          placeholder="Filter ticker…"
          value={tickerFilter}
          onChange={(e) => {
            setTickerFilter(e.target.value)
            setPage(0)
          }}
          className="min-w-[140px] flex-1 rounded-lg border border-navy-border bg-navy px-3 py-1.5 text-sm text-white placeholder:text-muted focus:border-teal focus:outline-none focus:ring-1 focus:ring-teal sm:max-w-xs"
        />
        <div className="flex items-center gap-1">
          {['all', 'BUY', 'SELL'].map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => {
                setActionFilter(a)
                setPage(0)
              }}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                actionFilter === a
                  ? 'bg-teal/20 text-teal ring-1 ring-teal/50'
                  : 'text-muted hover:text-white'
              }`}
            >
              {a === 'all' ? 'All' : a}
            </button>
          ))}
        </div>
        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value)
            setPage(0)
          }}
          className="rounded-lg border border-navy-border bg-navy px-2 py-1.5 text-sm text-white focus:border-teal focus:outline-none focus:ring-1 focus:ring-teal"
        >
          <option value="date-desc">Date ↓</option>
          <option value="date-asc">Date ↑</option>
          <option value="total-desc">Total ↓</option>
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[800px] border-collapse text-left text-sm">
          <thead className="sticky top-0 z-10 bg-[#0D1117] shadow-[0_1px_0_0_#00B4D8]">
            <tr className="text-xs uppercase tracking-wide text-muted">
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Ticker</th>
              <th className="px-4 py-3 font-medium">Action</th>
              <th className="px-4 py-3 text-right font-medium">Shares</th>
              <th className="px-4 py-3 text-right font-medium">Price</th>
              <th className="px-4 py-3 text-right font-medium">Total</th>
              <th className="px-4 py-3 font-medium">Notes</th>
              <th className="px-4 py-3 text-center font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {pageSlice.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10">
                  {Array.isArray(trades) && trades.length === 0 ? (
                    <EmptyState
                      icon="📓"
                      title="No trades yet"
                      subtitle="Log a buy or sell to build your history and P&L."
                      actionLabel={
                        typeof onEmptyLogTrade === 'function' ? 'Log trade' : undefined
                      }
                      onAction={
                        typeof onEmptyLogTrade === 'function' ? onEmptyLogTrade : undefined
                      }
                    />
                  ) : (
                    <p className="text-center text-sm text-muted">
                      No trades match your filters.
                    </p>
                  )}
                </td>
              </tr>
            ) : (
              pageSlice.map((row, i) => {
                const buy = row.action === 'BUY'
                const total = Number(row.total_cost) || 0
                const note = String(row.notes || '')
                const short = note.length > 30 ? `${note.slice(0, 30)}…` : note
                const alt = i % 2 === 1 ? 'bg-[#0D1117]/40' : ''
                return (
                  <tr
                    key={row.id}
                    className={`border-b border-navy-border/60 transition hover:bg-[#1C2128] ${alt}`}
                  >
                    <td className="whitespace-nowrap px-4 py-2.5 text-muted">
                      {formatDate(row.date)}
                    </td>
                    <td className="px-4 py-2.5 font-mono font-bold text-white">
                      {row.ticker}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${
                          buy ? 'bg-success/20 text-success' : 'bg-danger/20 text-danger'
                        }`}
                      >
                        {row.action}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-white">
                      {Number(row.quantity).toLocaleString('en-US', {
                        maximumFractionDigits: 8,
                      })}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-white">
                      {money.format(Number(row.price_per_share))}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono font-medium ${
                        buy ? 'text-success' : 'text-danger'
                      }`}
                    >
                      {money.format(total)}
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-2.5 text-muted" title={note}>
                      {short || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <button type="button" title="Edit trade" aria-label={`Edit trade ${row.id}`} onClick={() => onEdit?.(row)} className="mr-2 text-teal">Edit</button>
                      <button
                        type="button"
                        onClick={() => handleDeleteClick(row.id)}
                        className={`inline-flex items-center justify-center rounded-lg p-2 transition ${
                          confirmId === row.id
                            ? 'bg-danger/20 text-danger'
                            : 'text-muted hover:bg-danger/10 hover:text-danger'
                        }`}
                        title={confirmId === row.id ? 'Click again to confirm' : 'Delete'}
                      >
                        {confirmId === row.id ? (
                          <span className="text-xs font-medium">✓ confirm?</span>
                        ) : (
                          <TrashIcon className="h-5 w-5" />
                        )}
                      </button>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {totalRows > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-navy-border px-4 py-3 text-sm text-muted">
          <span>
            Showing {start}-{end} of {totalRows} trades
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="rounded-lg border border-navy-border px-3 py-1 hover:bg-navy-border disabled:cursor-not-allowed disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={safePage >= pageCount - 1}
              onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
              className="rounded-lg border border-navy-border px-3 py-1 hover:bg-navy-border disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
