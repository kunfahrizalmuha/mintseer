import { AppState } from 'react-native'

// Resolves once the app is on screen again, or after `maxMs`. Right after a wallet app hands control back, Android
// can still treat Mintseer as a background app for a moment, and on Data Saver background apps get no network.
export function waitForForeground(maxMs = 4000): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      sub.remove()
      resolve()
    }
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') done()
    })
    const timer = setTimeout(done, maxMs)
  })
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
