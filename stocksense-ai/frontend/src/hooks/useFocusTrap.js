import { useEffect, useRef } from 'react'

export function useFocusTrap(open, onClose) {
  const ref = useRef(null)
  useEffect(() => {
    if (!open || !ref.current) return
    const previous = document.activeElement
    const root = ref.current
    const selectors = 'button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select,a[href],[tabindex="0"]'
    root.querySelector(selectors)?.focus()
    const handle = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose?.(); return }
      if (event.key !== 'Tab') return
      const items = [...root.querySelectorAll(selectors)]
      const first = items[0], last = items.at(-1)
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    root.addEventListener('keydown', handle)
    return () => { root.removeEventListener('keydown', handle); previous?.focus() }
  }, [open, onClose])
  return ref
}
