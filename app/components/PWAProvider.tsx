'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { App as CapacitorApp } from '@capacitor/app'

import { APP_VERSION } from '@/version'
import { markLocalChecklistUsage } from '@/lib/featureUsage'
import { handleNativeBack } from '@/lib/nativeBack'
import { installPushListeners, syncPushRegistration } from '@/lib/pushNotifications'
import { supabase } from '@/lib/supabaseClient'

// BeforeInstallPromptEvent isn't part of TypeScript's DOM lib — it's a
// Chromium-only extension, not a web standard — so its shape is declared
// locally rather than pulling in a third-party types package for one event.
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type PWAInstallContextValue = {
  canInstall: boolean
  promptInstall: () => Promise<void>
}

const PWAInstallContext = createContext<PWAInstallContextValue>({
  canInstall: false,
  promptInstall: async () => {},
})

export function usePWAInstall() {
  return useContext(PWAInstallContext)
}

// Replaces the same-day ServiceWorkerRegister.tsx (never pushed, so renamed
// rather than deprecated) — registers public/sw.js and now also captures
// the browser's beforeinstallprompt event, both as early as possible at the
// root of the app. Registration has to happen here because Android won't
// offer a real install prompt without an active service worker;
// beforeinstallprompt has to be listened for here specifically because the
// browser fires it once, early, and only to a listener that's already
// attached — a component that mounts later (MainScreen's own Housekeeping
// row, added same day) could easily miss it. Wraps {children} rather than
// sitting beside them so the captured prompt is reachable from anywhere via
// usePWAInstall().
//
// Prompted by an owner report, 2026-08-18: he accepted the browser's own
// one-shot install offer during a magic-link sign-in and then couldn't find
// the resulting icon anywhere on his phone (see the decisions log — Android
// Chrome's "Install" typically adds the app to the app drawer like any
// other installed app, not directly to the home screen; the two are easy to
// conflate, and the browser's own install banner only ever appears once,
// opportunistically). MainScreen's new "Install" Housekeeping row is the
// deliberate, findable, repeatable alternative — only rendered when
// canInstall is true, so it never shows a dead control on a browser that
// doesn't support installation or a device that already has it installed.
// Minimum time between version checks triggered by 'visibilitychange'/
// 'focus' — same debounce shape as MainScreen.tsx's own refetch-on-focus,
// guarding against both events firing for the same tab switch.
const VERSION_CHECK_MIN_INTERVAL_MS = 5000

export default function PWAProvider({ children }: { children: React.ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)

  // Stale-build detection (2026-09-18, owner-reported) — an iPhone tester
  // was stuck 100 builds behind with no signal anything was wrong, iOS
  // Safari's own well-documented aggressive caching for installed PWAs (see
  // the "An iPhone often fails to update a Progressive Web App" writeup
  // Jim forwarded). Rather than hope iOS notices a change to sw.js/the
  // manifest on its own — the doc's own "Delayed Detection" section notes
  // that check can take up to 24 hours by default — this actively compares
  // the APP_VERSION baked into the bundle actually running against
  // /api/version's always-fresh response (no-store, so it's never itself a
  // stale cached read) on mount and whenever the tab/window regains focus.
  // A mismatch means new code has already been deployed; this is purely a
  // notice-and-offer-to-reload, never a forced reload, so nothing gets lost
  // mid-edit. Also nudges the service worker to check for its own update
  // (registration.update() forces a fresh, cache-busted fetch of sw.js per
  // spec) — the doc's other suggested developer fix, "Bypass Cache on
  // Load."
  const [updateAvailable, setUpdateAvailable] = useState(false)
  const lastVersionCheckRef = useRef(0)

  useEffect(() => {
    let cancelled = false

    async function checkForUpdate() {
      lastVersionCheckRef.current = Date.now()
      try {
        const res = await fetch('/api/version', { cache: 'no-store' })
        const data: { version?: string } = await res.json()
        if (!cancelled && data.version && data.version !== APP_VERSION) {
          setUpdateAvailable(true)
        }
      } catch {
        // No network, or the check itself failed — nothing to report; the
        // next focus/visibility change tries again.
      }
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then((regs) => {
          regs.forEach((r) => r.update().catch(() => {}))
        })
      }
    }

    checkForUpdate()

    function handleWake() {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastVersionCheckRef.current < VERSION_CHECK_MIN_INTERVAL_MS) return
      checkForUpdate()
    }

    document.addEventListener('visibilitychange', handleWake)
    window.addEventListener('focus', handleWake)

    // Native app-foreground detection (2026-11-02, owner-reported: stuck 9
    // commits behind, only fixed by a full force-quit-and-relaunch — never
    // caught by an ordinary background/foreground cycle). Root cause:
    // inside a Capacitor WKWebView, bringing the app back from the
    // background via the Home button or app switcher does NOT reliably
    // fire the page's own visibilitychange/focus DOM events the way
    // backgrounding a browser tab does — the WebView is never literally
    // hidden from the native view hierarchy the way a backgrounded browser
    // tab is, so the DOM-level signal this effect otherwise relies on can
    // simply never arrive. @capacitor/app's own appStateChange event is
    // the correct, OS-level signal for exactly this transition — it fires
    // whether or not the WebView's own DOM events do, which is the entire
    // reason this plugin is already a dependency here (see the appUrlOpen
    // effect below). No-ops on web/desktop via the isNativePlatform()
    // guard, same convention as that effect.
    let appStateListenerPromise: ReturnType<typeof CapacitorApp.addListener> | null = null
    if (Capacitor.isNativePlatform()) {
      appStateListenerPromise = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) return
        if (Date.now() - lastVersionCheckRef.current < VERSION_CHECK_MIN_INTERVAL_MS) return
        checkForUpdate()
      })
    }

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', handleWake)
      window.removeEventListener('focus', handleWake)
      appStateListenerPromise?.then((handle) => handle.remove())
    }
  }, [])

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Best-effort — a failed registration just means no install
        // prompt; the rest of the app is unaffected either way.
      })
    }

    function handleBeforeInstallPrompt(e: Event) {
      e.preventDefault()
      setDeferredPrompt(e as BeforeInstallPromptEvent)
    }
    function handleAppInstalled() {
      setDeferredPrompt(null)
    }
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [])

  // Android App Links deep-link handling (2026-10-21) — the manifest's own
  // autoVerify intent-filter (AndroidManifest.xml) plus a hosted
  // assetlinks.json are what make Android launch this app instead of a
  // browser tab for a wouldyouplease.com link in the first place, but that
  // alone only lands on this app's configured start page
  // (capacitor.config.ts's server.url, the site root) — the actual tapped
  // path (e.g. /contacts/<id> from a notification email) is carried
  // separately on the launching Intent, and nothing reads it without this
  // listener. @capacitor/app's appUrlOpen event fires with that full URL
  // on both a cold start via the link and a already-running app receiving
  // a new one (MainActivity's existing singleTask launchMode routes the
  // latter through onNewIntent rather than a second instance). The
  // WebView's own origin already IS https://www.wouldyouplease.com (same
  // remote-content config comment above), so reassigning location straight
  // to the intercepted URL is a same-origin navigation, not a cross-origin
  // jump — simplest correct way to actually land on the right page, same
  // as a normal browser following that link would. A target route's own
  // RequireAuth (e.g. /contacts/[id]) still gates it exactly as it always
  // has; this only changes which shell the link opens into, never what
  // that page itself requires. No-ops entirely on web/desktop/iOS-without-
  // this-wiring via the isNativePlatform() guard.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return

    const listenerPromise = CapacitorApp.addListener('appUrlOpen', (event) => {
      if (!event.url) return
      // Tester Checklist's Android "Confirm links open the app" row
      // (2026-11-27) — a link reaching this listener IS that confirmation.
      markLocalChecklistUsage('link_opened_app')
      try {
        window.location.href = event.url
      } catch {
        // Malformed or unexpected URL — nothing to navigate to; the app
        // just stays wherever it already was.
      }
    })

    return () => {
      listenerPromise.then((handle) => handle.remove())
    }
  }, [])

  // Push notifications (2026-12-01, migration 108). Installs the tap
  // handler (same-origin navigation to the item, like appUrlOpen above)
  // and reports this device's token and notification permission on launch,
  // whenever the app returns to the foreground, and on sign-in — so the
  // server learns when someone turns notifications off in Settings.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return

    installPushListeners((path) => {
      window.location.href = path
    })
      .then(() => syncPushRegistration())
      .catch((err) => console.error('[push] setup failed', err))

    const appState = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) syncPushRegistration()
    })
    const { data: auth } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN') syncPushRegistration()
    })

    return () => {
      appState.then((handle) => handle.remove())
      auth.subscription.unsubscribe()
    }
  }, [])

  // Android hardware back button (2026-11-10, owner-reported) — nothing in
  // this codebase was ever listening for it, so it did whatever Android's
  // own un-handled default is (often nothing). This mattered in practice
  // because of the effect just above: appUrlOpen's own
  // window.location.href reassignment is a real page navigation, not a
  // client-side route change — it pushes the tapped link's page onto the
  // WebView's session history ahead of whatever was already open (e.g.
  // Main Screen), rather than replacing it, so a plain history.back() can
  // reach it again. @capacitor/app's own backButton event already reports
  // canGoBack for exactly this check; this isn't Android-only by the plugin's
  // own design, but isNativePlatform() already scopes every other native-
  // only effect in this file the same way, and iOS has no hardware back
  // button to wire regardless. Exits the app only when there's truly
  // nowhere left to go back to, matching the platform's own expected
  // behavior for a back press at an app's root screen.
  //
  // handleNativeBack() first (2026-12-24, owner-reported real bug): Main
  // Screen's Counts-mode "drill" into a single list is pure client-side
  // React state, never a pushed history entry, so pressing back while
  // drilled in found nothing real to go back to and closed the whole app
  // instead of returning to the Level 1 summary the on-screen Close button
  // already does correctly. nativeBack.ts's own registry lets any mounted
  // screen intercept the hardware back button for exactly this kind of
  // in-page state first — only history.back()/exitApp() when nothing
  // claimed it.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return

    const listenerPromise = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (handleNativeBack()) return
      if (canGoBack) {
        window.history.back()
      } else {
        CapacitorApp.exitApp()
      }
    })

    return () => {
      listenerPromise.then((handle) => handle.remove())
    }
  }, [])

  // iPhone app only (2026-12-27, owner-reported with screenshots): the
  // native shell's contentInset 'automatic' switches while the app is in
  // use. On the first screen the page fills the display and must clear the
  // status bar itself; after moving between screens the shell can push the
  // page down below the status bar, while iOS still reports the same
  // safe-area inset, so the header left that room twice. The page gets
  // shorter by the inset when that happens, so compare its height with the
  // screen's and set --safe-top (globals.css) to match, both ways. Observed
  // rather than checked on 'resize': the first version did that and missed
  // the switch on a real iPhone.
  useEffect(() => {
    if (Capacitor.getPlatform() !== 'ios') return
    document.documentElement.toggleAttribute('data-native-ios', true)
    const page = document.createElement('div')
    page.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100dvh;visibility:hidden;pointer-events:none'
    const inset = document.createElement('div')
    inset.style.cssText = 'position:fixed;top:0;left:0;width:0;height:env(safe-area-inset-top, 0px);visibility:hidden;pointer-events:none'
    document.body.append(page, inset)
    function check() {
      const insetHeight = inset.getBoundingClientRect().height
      const pageHeight = page.getBoundingClientRect().height
      // 1px of slack for fractional heights.
      const shellMadeRoom = insetHeight > 0 && pageHeight <= window.screen.height - insetHeight + 1
      document.documentElement.toggleAttribute('data-native-inset', shellMadeRoom)
    }
    check()
    const observer = new ResizeObserver(check)
    observer.observe(page)
    observer.observe(inset)
    return () => {
      observer.disconnect()
      page.remove()
      inset.remove()
    }
  }, [])

  // Default standalone-window width (2026-08-18, owner-reported) — the
  // manifest itself has no field for a preferred launch size (confirmed via
  // web.dev's own PWA documentation: "There is no way to define your PWA's
  // preferred size and position within the manifest"); Chrome's own default
  // for a freshly-installed desktop PWA is "a percentage of the current
  // screen, with a maximum resolution of 1920x1080," which is far wider
  // than this app's own 480px .frame-none content column and left most of
  // the window as bare grey letterboxing on the owner's laptop. Chrome does
  // remember whatever size the user last leaves the window at (already
  // true before this change — the owner's own report confirmed it, "the
  // next time the WYP app is opened... it remembers the page width"), so a
  // one-time window.resizeTo() call on standalone launch is exactly the
  // sanctioned mechanism here, not a workaround — it just does automatically
  // what the owner was already doing by hand. 552×968 matches the pulled-in
  // size the owner's own screenshot demonstrated as comfortable, rather
  // than an arbitrary guess. Effect deps are `[]`, not re-run per route —
  // PWAProvider wraps the whole app in layout.tsx and only truly remounts
  // on a fresh window launch, so this fires once per open, the same moment
  // Chrome would otherwise apply its own oversized default. No-ops
  // harmlessly on mobile (resizeTo has no effect there, per the same
  // web.dev documentation) and inside a normal browser tab (gated on
  // display-mode: standalone) — never touches the tabbed, non-installed
  // experience most visitors still use.
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!window.matchMedia('(display-mode: standalone)').matches) return
    try {
      window.resizeTo(552, 968)
    } catch {
      // Some platforms refuse resizeTo outright — harmless to skip.
    }
  }, [])

  const promptInstall = useCallback(async () => {
    if (!deferredPrompt) return
    await deferredPrompt.prompt()
    await deferredPrompt.userChoice
    // The captured event can only be used once regardless of outcome —
    // Chrome fires a fresh beforeinstallprompt later if still eligible.
    setDeferredPrompt(null)
  }, [deferredPrompt])

  return (
    <PWAInstallContext.Provider value={{ canInstall: deferredPrompt !== null, promptInstall }}>
      {children}
      {updateAvailable && (
        <div className="updatebanner">
          <span>A new version of Would You Please is available.</span>
          <div className="updatebanner-acts">
            <button className="updatebanner-reload" type="button" onClick={() => window.location.reload()}>
              Reload
            </button>
            <button className="updatebanner-dismiss" type="button" onClick={() => setUpdateAvailable(false)}>
              Dismiss
            </button>
          </div>
        </div>
      )}
    </PWAInstallContext.Provider>
  )
}
