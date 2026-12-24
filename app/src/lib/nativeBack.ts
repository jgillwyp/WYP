// Native Android hardware back button — a small in-page interception
// registry (2026-12-24, owner-reported on a real phone). PWAProvider.tsx's
// own backButton listener (2026-11-10) only ever knew about real browser/
// WebView history (window.history.back() if canGoBack, else exitApp()) —
// correct for the one case it was originally built for (appUrlOpen's own
// real page navigation), but Main Screen's Counts-mode "drill" into a
// single list (countsDrill) is pure client-side React state, never a
// pushed history entry, so pressing back while drilled in found nothing
// to go back to and closed the whole app instead of just returning to the
// Level 1 summary — the same thing the Close button on screen already
// does correctly.
//
// A page that wants the hardware back button to close an in-page overlay
// or drill-down first (before falling through to real history/exit)
// registers a handler here; PWAProvider.tsx's listener tries the most
// recently registered one first (closest to "the current page"), and
// only falls back to its own history/exit logic if nothing handled it.
// Generic on purpose — any future screen with the same "overlay/drill
// should close on back before anything else" need can reuse this, not
// just Main Screen.
'use client'

type BackHandler = () => boolean

const handlers: BackHandler[] = []

/** Registers a handler; returns the unregister function (call it on unmount, or whenever the handler's own closure goes stale). */
export function registerBackHandler(handler: BackHandler): () => void {
  handlers.push(handler)
  return () => {
    const i = handlers.indexOf(handler)
    if (i !== -1) handlers.splice(i, 1)
  }
}

/** Called by PWAProvider.tsx's own backButton listener — true means a registered handler handled it, so the caller should do nothing further. */
export function handleNativeBack(): boolean {
  for (let i = handlers.length - 1; i >= 0; i--) {
    if (handlers[i]()) return true
  }
  return false
}
