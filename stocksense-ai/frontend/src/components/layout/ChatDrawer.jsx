import { useCallback } from 'react'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { useStockStore } from '../../store/useStockStore'
import ChatPage from '../../pages/ChatPage'

export function ChatDrawer() {
  const open = useStockStore((s) => s.chatDrawerOpen)
  const setOpen = useStockStore((s) => s.setChatDrawerOpen)
  const close = useCallback(() => setOpen(false), [setOpen])
  const dialogRef = useFocusTrap(open, close)
  const toggle = useStockStore((s) => s.toggleChatDrawer)
  const streaming = useStockStore((s) => s.chatIsStreaming)

  return (
    <>
      <button
        type="button"
        onClick={toggle}
        className={`fixed bottom-6 right-6 z-[60] flex h-14 w-14 items-center justify-center rounded-full bg-teal text-2xl text-navy shadow-lg ring-2 ring-navy/50 transition hover:bg-teal-light hover:ring-teal/40 ${
          streaming ? 'animate-pulse' : ''
        }`}
        aria-label={open ? 'Close chat' : 'Open chat'}
        title="AI Chat"
      >
        🤖
      </button>

      {open ? (
        <button
          type="button"
          className="fixed inset-0 z-[55] bg-black/55"
          aria-label="Close chat overlay"
          onClick={() => setOpen(false)}
        />
      ) : null}

      <aside
        ref={dialogRef}
        role={open ? 'dialog' : undefined}
        aria-modal={open || undefined}
        aria-label="Research chat"
        className={`fixed bottom-0 right-0 top-14 z-[56] flex w-[420px] max-w-[100vw] flex-col border-l border-navy-border bg-navy shadow-2xl transition-transform duration-300 ease-out ${
          open ? 'translate-x-0' : 'pointer-events-none translate-x-full'
        }`}
        aria-hidden={!open}
      >
        {open ? (
          <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
            <ChatPage embedded />
          </div>
        ) : null}
      </aside>
    </>
  )
}
