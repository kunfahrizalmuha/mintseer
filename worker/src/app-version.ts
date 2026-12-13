import { dataResponse } from './http'

// The newest Mintseer release. The app compares its own version code with this and tells the user when an update
// is out. To announce a release: build the APK with a higher android.versionCode, publish it, then either bump this
// constant and redeploy, or set the APP_LATEST_JSON variable on the host to the same shape (no code change).
export const APP_LATEST = {
  notes: [
    'Swaps and transfers reach Solana after you approve them: your wallet signs, and Mintseer sends once it is back on screen, retrying through its own server. Tested with real buys and sells on mainnet.',
    'After a buy or a sell, Mintseer waits for Solana to confirm it, then shows what you got with quick ways to see the chart, open your wallet, or sell (or buy again).',
    'Swaps are built from a price fetched the moment you tap, and you can allow 1%, 3% or 5% price movement (3% is the default for small, fast-moving tokens), so they stop failing when the price ticks.',
    'Prices and quotes stop refreshing while your wallet app is in front, and a failed refresh keeps the last good quote.',
    'The Wallets screen explains where your private key and recovery phrase live, and why Mintseer never has them.',
    'Plainer words across the app, and fairer checks for real project tokens such as SKR.',
  ],
  publishedAt: '2026-12-14',
  url: 'https://github.com/kunfahrizalmuha/mintseer/releases/latest',
  version: '1.3.7',
  versionCode: 12,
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
