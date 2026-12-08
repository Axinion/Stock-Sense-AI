import { useEffect, useRef, useState } from 'react'
import axios from '../../api/client'
import { ArrowDownTrayIcon, ChevronDownIcon } from '@heroicons/react/24/outline'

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
    const all = []
    for (let offset=0; ; offset+=500) {
      const { data } = await axios.get('/api/journal/trades', { params:{ limit:500, offset } })
      all.push(...data.trades)
      if (all.length >= data.total) return all
    }
  }

  async function exportCsv() {
    setLoading(true)
    setOpen(false)
    try {
      const { data: csvContent } = await axios.get('/api/journal/export', { responseType:'text' })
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
