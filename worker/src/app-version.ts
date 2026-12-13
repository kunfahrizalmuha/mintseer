import { dataResponse } from './http'

// The newest Mintseer release. The app compares its own version code with this and tells the user when an update
// is out. To announce a release: build the APK with a higher android.versionCode, publish it, then either bump this
// constant and redeploy, or set the APP_LATEST_JSON variable on the host to the same shape (no code change).
export const APP_LATEST = {
  notes: [
    'Fairer checks for real project tokens: printing or freezing power held by a program (like SKR staking rewards or liquid staking) is now a caution, not a fail. The real Seeker token no longer shows as Avoid.',
    'The big holders check counts staking vaults, trading pools and shared vaults apart from personal wallets.',
    'The "Seeker verified" badge and the unlimited watchlist need a wallet you connected, not a pasted address.',
    'Clear messages for every wallet and network error, and a balance check before your wallet opens.',
    'Connecting and signing happen in one visit to your wallet app.',
  ],
  publishedAt: '2026-12-13',
  url: 'https://github.com/kunfahrizalmuha/mintseer/releases/latest',
  version: '1.3.4',
  versionCode: 9,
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
