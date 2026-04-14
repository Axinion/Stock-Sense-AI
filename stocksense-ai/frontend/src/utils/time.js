/**
 * @param {string | null | undefined} publishedAt ISO string from API
 */
export function formatRelativeTime(publishedAt) {
  if (!publishedAt) return ''
  const t = Date.parse(publishedAt)
  if (Number.isNaN(t)) return ''
  const diffMs = Date.now() - t
  const sec = Math.floor(diffMs / 1000)
  if (sec < 0) return 'just now'
  const min = Math.floor(sec / 60)
  if (min < 1) return 'just now'
  if (min < 60) return `${min}m ago`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h ago`
  const day = Math.floor(hr / 24)
  if (day < 7) return `${day}d ago`
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
