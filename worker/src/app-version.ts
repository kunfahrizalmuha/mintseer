import { dataResponse } from './http'

// The newest Mintseer release. The app compares its own version code with this and tells the user when an update
// is out. To announce a release: build the APK with a higher android.versionCode, publish it, then either bump this
// constant and redeploy, or set the APP_LATEST_JSON variable on the host to the same shape (no code change).
export const APP_LATEST = {
  notes: [
    'Your wallet is read live from Solana: right after a buy the new token is there and your SOL is lower, and a sold token is gone.',
    'History in plain words with token logos: Bought PUNCH, 73.23 PUNCH for 0.004 SOL; Sold, Swapped, Sent and Received too.',
    'Holdings show how many of each token you have, next to their value and price. Wallet X-ray shows the same for any wallet.',
    'After a buy or a sell, Mintseer waits for Solana to confirm it, then shows what you got with quick ways to the chart, your wallet, or the other side of the trade.',
    'Swaps are built from a price fetched the moment you tap, with 1%, 3% or 5% price movement allowed.',
  ],
  publishedAt: '2026-12-14',
  url: 'https://github.com/kunfahrizalmuha/mintseer/releases/latest',
  version: '1.3.8',
  versionCode: 13,
}

type Latest = typeof APP_LATEST

function fromEnv(raw: string | undefined): Latest | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<Latest>
    if (typeof value.version !== 'string' || typeof value.versionCode !== 'number' || typeof value.url !== 'string') {
      return null
    }
    return { ...APP_LATEST, ...value, notes: Array.isArray(value.notes) ? value.notes.map(String) : [] }
  } catch {
    return null
  }
}

export function appLatestResponse(env: { APP_LATEST_JSON?: string }) {
  const latest = fromEnv(env.APP_LATEST_JSON) ?? APP_LATEST
  // Never cached: Android's HTTP client keeps a disk cache, and a stale answer would hide a new release.
  return dataResponse(JSON.stringify(latest), 200, 0, 'Mintseer', 'NONE')
}
