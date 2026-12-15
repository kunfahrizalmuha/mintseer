import { dataResponse } from './http'

// The newest Mintseer release. The app compares its own version code with this and tells the user when an update
// is out. To announce a release: build the APK with a higher android.versionCode, publish it, then either bump this
// constant and redeploy, or set the APP_LATEST_JSON variable on the host to the same shape (no code change).
export const APP_LATEST = {
  notes: [
    'Buy with card or Google Pay: pick SOL or USDC and an amount, and MoonPay opens inside Mintseer. Your address is copied first, so you only paste it.',
    'Add money now has three clear ways: card or Google Pay, receive from another wallet, or an exchange (Pintu, Indodax and Tokocrypto take rupiah by bank transfer or QRIS).',
    'Since 1.5.0: create as many wallets as you like right in Mintseer, or import one with its recovery words.',
  ],
  publishedAt: '2026-12-15',
  url: 'https://github.com/kunfahrizalmuha/mintseer/releases/latest',
  version: '1.5.2',
  versionCode: 19,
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
