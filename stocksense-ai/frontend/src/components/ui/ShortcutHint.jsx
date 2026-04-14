export default function ShortcutHint({ keys }) {
  if (!Array.isArray(keys) || keys.length === 0) return null
  return (
    <span className="inline-flex items-center gap-1">
      {keys.map((k, i) => (
        <span key={`${k}-${i}`} className="inline-flex items-center gap-1">
          {i > 0 ? <span className="text-[11px] text-muted">+</span> : null}
          <kbd className="rounded-md border border-[#30363D] bg-[#21262D] px-1.5 py-0.5 font-mono text-[11px] text-white">
            {k}
          </kbd>
        </span>
      ))}
    </span>
  )
}
