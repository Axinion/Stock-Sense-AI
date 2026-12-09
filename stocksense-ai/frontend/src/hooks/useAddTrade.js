import axios from '../api/client'
import { useCallback } from 'react'
import { useToastStore } from '../store/useToastStore'
import { useStockStore } from '../store/useStockStore'

function extractErrorMessage(err) {
  if (axios.isAxiosError(err)) {
    const d = err.response?.data
    if (typeof d === 'string') return d
    if (d?.detail) {
      if (typeof d.detail === 'string') return d.detail
      if (Array.isArray(d.detail)) return d.detail.map((x) => x.msg || x).join(', ')
    }
    if (d?.error) return String(d.error)
    return err.message || 'Request failed'
  }
  if (err instanceof Error) return err.message
  return String(err)
}

/** POST a journal trade and notify; triggers journal refresh if registered. */
export function useAddTrade() {
  const success = useToastStore((s) => s.success)
  const errToast = useToastStore((s) => s.error)

  return useCallback(
    async (tradeData) => {
      try {
        await axios.post('/api/journal/trades', tradeData)
        success('✅ Trade logged!')
        useStockStore.getState().journalRefresh?.()
      } catch (e) {
        const msg = extractErrorMessage(e)
        errToast(msg)
        throw e
      }
    },
    [success, errToast],
  )
}
