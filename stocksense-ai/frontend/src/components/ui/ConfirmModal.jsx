import { useFocusTrap } from '../../hooks/useFocusTrap'
import { useEffect } from 'react'
import { AnimatePresence, motion as M } from 'framer-motion'

export default function ConfirmModal({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  confirmColor = '#FC8181',
  onConfirm,
  onCancel,
}) {
  const dialogRef = useFocusTrap(isOpen, onCancel)
  useEffect(() => {
    if (!isOpen) return undefined
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onCancel?.()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onCancel])

  return (
    <AnimatePresence>
      {isOpen ? (
        <M.div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <button
            type="button"
            aria-label="Close confirm modal"
            className="absolute inset-0 bg-black/70"
            onClick={onCancel}
          />
          <M.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="relative z-10 w-full max-w-md rounded-xl border border-[#21262D] bg-[#161B22] p-5"
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            <h3 className="text-lg font-semibold text-white">{title}</h3>
            <p className="mt-2 text-sm text-muted">{message}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="rounded-lg border border-[#21262D] px-4 py-2 text-sm text-muted hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirm}
                className="rounded-lg px-4 py-2 text-sm font-medium text-white"
                style={{ backgroundColor: confirmColor }}
              >
                {confirmLabel}
              </button>
            </div>
          </M.div>
        </M.div>
      ) : null}
    </AnimatePresence>
  )
}
