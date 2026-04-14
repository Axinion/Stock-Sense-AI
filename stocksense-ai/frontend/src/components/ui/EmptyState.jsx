/**
 * @param {{
 *   icon: string
 *   title: string
 *   subtitle?: string
 *   actionLabel?: string
 *   onAction?: () => void
 *   className?: string
 * }} props
 */
export default function EmptyState({ icon, title, subtitle, actionLabel, onAction, className = '' }) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${className}`}
    >
      <span className="emoji-bob text-6xl leading-none" aria-hidden>
        {icon}
      </span>
      <h3 className="mt-4 text-lg font-semibold text-white">{title}</h3>
      {subtitle ? <p className="mt-2 max-w-md text-sm text-muted">{subtitle}</p> : null}
      {actionLabel && typeof onAction === 'function' ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 rounded-lg bg-teal px-4 py-2 text-sm font-medium text-navy transition hover:bg-teal-light"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  )
}
