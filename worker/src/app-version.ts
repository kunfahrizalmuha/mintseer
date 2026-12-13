import { dataResponse } from './http'

// The newest Mintseer release. The app compares its own version code with this and tells the user when an update
// is out. To announce a release: build the APK with a higher android.versionCode, publish it, then either bump this
// constant and redeploy, or set the APP_LATEST_JSON variable on the host to the same shape (no code change).
export const APP_LATEST = {
  notes: [
    'Wallet X-ray, your wallet and its history open in one to three seconds, and every loading screen shows each step as it finishes.',
    'History names every buy, sell and swap on any exchange, with where it ran: Jupiter, DFlow, Meteora DLMM, Raydium, Orca, PumpSwap, Pump.fun.',
    'Zero-value transfers and unrequested NFTs, the usual scam tricks, are flagged.',
  ],
  publishedAt: '2026-12-14',
  url: 'https://github.com/kunfahrizalmuha/mintseer/releases/latest',
  version: '1.3.9',
  versionCode: 14,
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
