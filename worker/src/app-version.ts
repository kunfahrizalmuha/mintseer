import { dataResponse } from './http'

// The newest Mintseer release. The app compares its own version code with this and tells the user when an update
// is out. To announce a release: build the APK with a higher android.versionCode, publish it, then either bump this
// constant and redeploy, or set the APP_LATEST_JSON variable on the host to the same shape (no code change).
export const APP_LATEST = {
  notes: [
    'Copy traders: follow any wallet, get an alert when it trades, and copy the trade with one tap.',
    'Wallet X-ray for your wallet or any other address: value, profit, risk and recent trades.',
    'Nine home screen widgets, now with token logos, 24 hour charts and market cap.',
    'New widgets: a large token chart and a feed of the traders you follow.',
    'The how-to tour now also shows copy traders and Wallet X-ray.',
  ],
  publishedAt: '2026-12-10',
  url: 'https://github.com/kunfahrizalmuha/mintseer/releases/latest',
  version: '1.3.1',
  versionCode: 6,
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
