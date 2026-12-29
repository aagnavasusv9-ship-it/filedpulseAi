import { useSyncExternalStore } from 'react'
import { registerSW } from 'virtual:pwa-register'

// Installing the app and moving to new versions.
let state = { prompt: null, update: null, installed: false }
const listeners = new Set()
const set = (patch) => { state = { ...state, ...patch }; listeners.forEach((l) => l()) }

export function startPwa() {
  // The browser offers this once, early, so it is kept until someone taps Install.
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); set({ prompt: e }) })
  window.addEventListener('appinstalled', () => set({ prompt: null, installed: true }))
  // A new version waits for a tap, so it can never reload the page mid-recording.
  const apply = registerSW({
    onNeedRefresh: () => set({ update: () => apply(true) }),
    onRegisteredSW: (_, registration) => {
      setInterval(() => { if (navigator.onLine) registration?.update().catch(() => {}) }, 60 * 60_000)
    },
  })
}

export const usePwa = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => state)

export async function install() {
  const { prompt } = state
  set({ prompt: null }) // each prompt can be used once
  await prompt.prompt()
}

export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
// iPhones and iPads have no install prompt, only the Share menu. iPads pose as Macs.
export const isApple = () => /iPhone|iPad/.test(navigator.userAgent)
  || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
