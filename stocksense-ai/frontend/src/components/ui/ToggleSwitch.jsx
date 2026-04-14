import { motion as M } from 'framer-motion'

/**
 * @param {{ checked: boolean, onChange: (next: boolean) => void, label: string, hint?: string }} props
 */
export default function ToggleSwitch({ checked, onChange, label, hint }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full cursor-pointer items-start gap-3 rounded-lg border border-transparent p-1 text-left transition hover:border-navy-border/80"
    >
      <span className="min-w-0 flex-1 pt-0.5">
        <span className="block text-sm font-medium text-white">{label}</span>
        {hint ? <span className="mt-0.5 block text-xs text-muted">{hint}</span> : null}
      </span>
      <span
        className="relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full"
        style={{ backgroundColor: checked ? '#00B4D8' : '#21262D' }}
      >
        <M.span
          className="absolute top-0.5 left-0.5 inline-block h-5 w-5 rounded-full bg-white shadow"
          initial={false}
          animate={{ x: checked ? 20 : 0 }}
          transition={{ type: 'spring', stiffness: 500, damping: 32 }}
        />
      </span>
    </button>
  )
}
