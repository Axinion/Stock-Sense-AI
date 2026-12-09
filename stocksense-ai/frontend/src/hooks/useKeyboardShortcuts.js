import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStockStore } from '../store/useStockStore'

function isTypingTarget(el) {
  if (!el || !(el instanceof Element)) return false
  const tag = el.tagName
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return true
  if (el.isContentEditable) return true
  return false
}

function hasTextSelection() {
  try {
    const sel = window.getSelection()?.toString() ?? ''
    return sel.length > 0
  } catch {
    return false
  }
}

export function useKeyboardShortcuts() {
  const navigate = useNavigate()
  const location = useLocation()

  const chatDrawerOpen = useStockStore((s) => s.chatDrawerOpen)
  const setChatDrawerOpen = useStockStore((s) => s.setChatDrawerOpen)
  const toggleChatDrawer = useStockStore((s) => s.toggleChatDrawer)
  const keyboardHelpOpen = useStockStore((s) => s.keyboardHelpOpen)
  const setKeyboardHelpOpen = useStockStore((s) => s.setKeyboardHelpOpen)

  useEffect(() => {
    const onKeyDown = (event) => {
      const target = event.target
      const typing = isTypingTarget(target)
      const mod = event.metaKey || event.ctrlKey

      if (event.key === 'Escape') {
        if (keyboardHelpOpen) {
          event.preventDefault()
          setKeyboardHelpOpen(false)
          return
        }
        if (chatDrawerOpen) {
          event.preventDefault()
          setChatDrawerOpen(false)
          return
        }
        const closeForm = useStockStore.getState().journalCloseTradeForm
        if (typeof closeForm === 'function') {
          const handled = closeForm()
          if (handled) {
            event.preventDefault()
            return
          }
        }
        const active = document.activeElement
        if (active?.tagName === 'INPUT' && active.getAttribute('aria-label') === 'Search ticker') {
          event.preventDefault()
          useStockStore.getState().requestSearchBlur?.()
          return
        }
        return
      }

      if (event.key === '?' && !mod && !event.altKey) {
        if (typing) return
        event.preventDefault()
        setKeyboardHelpOpen(!useStockStore.getState().keyboardHelpOpen)
        return
      }

      if ((event.key === '/' || event.code === 'Slash') && !mod && !event.shiftKey) {
        if (typing) return
        event.preventDefault()
        useStockStore.getState().requestSearchFocus?.()
        return
      }

      if (mod && (event.key === 'k' || event.key === 'K')) {
        if (typing) return
        event.preventDefault()
        useStockStore.getState().requestSearchFocus?.()
        return
      }

      if (mod && (event.key === 'j' || event.key === 'J')) {
        if (typing) return
        event.preventDefault()
        navigate('/journal')
        return
      }

      if (mod && (event.key === 'w' || event.key === 'W')) {
        if (typing) return
        event.preventDefault()
        navigate('/watchlist')
        return
      }

      if (mod && (event.key === 'd' || event.key === 'D')) {
        if (typing) return
        event.preventDefault()
        navigate('/')
        return
      }

      if (mod && event.shiftKey && (event.key === 'c' || event.key === 'C')) {
        if (typing) return
        if (hasTextSelection()) return
        event.preventDefault()
        toggleChatDrawer()
        return
      }

      if (mod && (event.key === 'l' || event.key === 'L')) {
        if (typing) return
        if (location.pathname !== '/journal') return
        event.preventDefault()
        useStockStore.getState().journalOpenTradeForm?.()
        return
      }

      if ((event.key === 'r' || event.key === 'R') && !mod && !event.altKey) {
        if (typing) return
        const path = location.pathname
        if (path === '/journal') {
          event.preventDefault()
          useStockStore.getState().journalRefresh?.()
          return
        }
        if (path === '/watchlist') {
          event.preventDefault()
          useStockStore.getState().watchlistRefresh?.()
          return
        }
        if (path === '/chart') {
          event.preventDefault()
          useStockStore.getState().chartRefetch?.()
          return
        }
        return
      }

      if (/^[1-6]$/.test(event.key) && !mod && !event.altKey) {
        if (typing) return
        if (location.pathname !== '/chart') return
        event.preventDefault()
        const idx = Number.parseInt(event.key, 10) - 1
        useStockStore.getState().chartTimeframeByIndex?.(idx)
        return
      }
    }

    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [
    chatDrawerOpen,
    keyboardHelpOpen,
    location.pathname,
    navigate,
    setChatDrawerOpen,
    setKeyboardHelpOpen,
    toggleChatDrawer,
  ])
}
