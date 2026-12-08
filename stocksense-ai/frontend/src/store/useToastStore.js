import { create } from 'zustand'

function makeId() {
  return Date.now() + Math.random()
}

export const useToastStore = create((set, get) => ({
  toasts: [],

  addToast: (type, message, duration = 3000) => {
    const id = makeId()
    const toast = { id, type, message: String(message ?? ''), duration: Number(duration) || 3000 }
    set((state) => {
      const next = [...state.toasts, toast]
      return { toasts: next.length > 5 ? next.slice(next.length - 5) : next }
    })
    window.setTimeout(() => {
      const { removeToast } = get()
      removeToast(id)
    }, toast.duration)
    return id
  },

  removeToast: (id) => {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }))
  },

  success: (message, duration = 3000) => get().addToast('success', message, duration),
  error: (message, duration = 5000) => get().addToast('error', message, duration),
  warning: (message, duration = 4000) => get().addToast('warning', message, duration),
  info: (message, duration = 3000) => get().addToast('info', message, duration),
}))

export const toastActions = Object.fromEntries(['success','error','warning','info'].map((name) => [name, (...args) => useToastStore.getState()[name](...args)]))
