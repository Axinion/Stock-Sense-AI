import { useEffect, useRef, useState } from 'react'
import axios from 'axios'
import { ArrowDownTrayIcon, ChevronDownIcon } from '@heroicons/react/24/outline'

function escapeCsvCell(val) {
  const s = String(val ?? '')
  if (s.includes('"') || s.includes(',') || s.includes('\n')) {
    return `"${s.replaceAll('"', '""')}"`
  }
  return s
}

function triggerDownload(content, type, filename) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export default function ExportButton() {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const rootRef = useRef(null)

  useEffect(() => {
    const onDocClick = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('click', onDocClick)
    return () => document.removeEventListener('click', onDocClick)
  }, [])

  async function fetchTrades() {
    const { data } = await axios.get('/api/journal/trades', {
      params: { limit: 500, offset: 0 },
    })
    return Array.isArray(data?.trades) ? data.trades : []
  }

  async function exportCsv() {
    setLoading(true)
    setOpen(false)
    try {
      const trades = await fetchTrades()
      const headers = ['Date', 'Ticker', 'Action', 'Shares', 'Price', 'Total', 'Notes']
      const rows = trades.map((t) => [
        t.date,
        t.ticker,
        t.action,
        t.quantity,
        t.price_per_share,
        t.total_cost,
        t.notes ?? '',
      ])
      const csvContent = [headers, ...rows]
        .map((r) => r.map(escapeCsvCell).join(','))
        .join('\n')
      const stamp = new Date().toISOString().slice(0, 10)
      triggerDownload(csvContent, 'text/csv', `journal_export_${stamp}.csv`)
    } finally {
      setLoading(false)
    }
  }

  async function exportJson() {
    setLoading(true)
    setOpen(false)
    try {
      const trades = await fetchTrades()
      const stamp = new Date().toISOString().slice(0, 10)
      triggerDownload(JSON.stringify(trades, null, 2), 'application/json', `journal_export_${stamp}.json`)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={loading}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-white/60 px-3 py-2 text-sm text-white transition hover:bg-white/10 disabled:opacity-50"
      >
        <ArrowDownTrayIcon className="h-4 w-4" />
        {loading ? 'Exporting…' : 'Export CSV'}
        <ChevronDownIcon className="h-4 w-4" />
      </button>
      {open ? (
        <div className="absolute right-0 z-20 mt-1 w-36 overflow-hidden rounded-lg border border-navy-border bg-[#161B22] shadow-lg">
          <button
            type="button"
            onClick={exportCsv}
            className="block w-full px-3 py-2 text-left text-sm text-white hover:bg-navy-border"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={exportJson}
            className="block w-full px-3 py-2 text-left text-sm text-white hover:bg-navy-border"
          >
            Export JSON
          </button>
        </div>
      ) : null}
    </div>
  )
}
