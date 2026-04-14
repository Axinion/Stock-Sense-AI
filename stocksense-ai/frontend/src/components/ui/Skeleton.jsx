const ROUNDED = {
  sm: 'rounded-sm',
  md: 'rounded-md',
  lg: 'rounded-lg',
  full: 'rounded-full',
}

/**
 * @param {{
 *   width?: string | number,
 *   height?: string | number,
 *   rounded?: 'sm' | 'md' | 'lg' | 'full',
 *   className?: string,
 * }} props
 */
export default function Skeleton({
  width = '100%',
  height = '1rem',
  rounded = 'md',
  className = '',
}) {
  const w = typeof width === 'number' ? `${width}px` : width
  const h = typeof height === 'number' ? `${height}px` : height
  return (
    <div
      className={`skeleton-shimmer ${ROUNDED[rounded] ?? ROUNDED.md} ${className}`}
      style={{ width: w, height: h }}
      aria-hidden
    />
  )
}
