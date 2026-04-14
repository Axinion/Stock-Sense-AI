import { useEffect, useState } from 'react'
import { AnimatePresence, motion as M } from 'framer-motion'
import { useToastStore } from '../../store/useToastStore'

const STYLES = {
  success: { bg: '#1a2e1a', border: '#48BB78', icon: '✅' },
  error: { bg: '#2e1a1a', border: '#FC8181', icon: '❌' },
  warning: { bg: '#2e2a1a', border: '#F6AD55', icon: '⚠️' },
  info: { bg: '#1a2230', border: '#00B4D8', icon: 'ℹ️' },
}

function ToastItem({ toast, onClose }) {
  const [progress, setProgress] = useState(100)
  const style = STYLES[toast.type] || STYLES.info

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setProgress(0))
    return () => window.cancelAnimationFrame(id)
  }, [])

  return (
    <M.div
      layout
      initial={{ x: 100, opacity: 0, scale: 0.95 }}
      animate={{ x: 0, opacity: 1, scale: 1 }}
      exit={{ x: 100, opacity: 0, scale: 0.96, transition: { duration: 0.2 } }}
      transition={{ type: 'spring', stiffness: 300, damping: 24 }}
      className="relative w-[320px] overflow-hidden rounded-lg border p-3 shadow-xl"
      style={{
        background: `linear-gradient(135deg, ${style.bg}, #0f1620)`,
        borderColor: style.border,
      }}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 text-sm">{style.icon}</span>
        <p className="flex-1 text-sm text-white">{toast.message}</p>
        <button
          type="button"
          onClick={() => onClose(toast.id)}
          className="text-muted transition hover:text-white"
          aria-label="Dismiss toast"
        >
          ×
        </button>
      </div>
      <div className="absolute inset-x-0 bottom-0 h-1 bg-white/10">
        <div
          className="h-full bg-white/60"
          style={{
            width: `${progress}%`,
            transition: `width ${toast.duration}ms linear`,
          }}
        />
      </div>
    </M.div>
  )
}

export default function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts)
  const removeToast = useToastStore((s) => s.removeToast)
  const visible = toasts.slice(-5)

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[9999] flex flex-col-reverse gap-2">
      <AnimatePresence>
        {visible.map((toast) => (
          <div key={toast.id} className="pointer-events-auto">
            <ToastItem toast={toast} onClose={removeToast} />
          </div>
        ))}
      </AnimatePresence>
    </div>
  )
}
