import { useMemo } from 'react'
import { useSettingsStore } from '../store/useSettingsStore'
import { useStockStore } from '../store/useStockStore'

/** Effective ticker: explicit selection, else settings default, else AAPL. */
export function useResolvedTicker() {
  const active = useStockStore((s) => s.activeTicker)
  const defaultTicker = useSettingsStore((s) => s.defaultTicker)
  return useMemo(() => {
    const a = active != null && String(active).trim() ? String(active).trim().toUpperCase() : ''
    if (a) return a
    const d = String(defaultTicker || 'AAPL')
      .trim()
      .toUpperCase()
    return d || 'AAPL'
  }, [active, defaultTicker])
}
