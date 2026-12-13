import { dataResponse } from './http'

// The newest Mintseer release. The app compares its own version code with this and tells the user when an update
// is out. To announce a release: build the APK with a higher android.versionCode, publish it, then either bump this
// constant and redeploy, or set the APP_LATEST_JSON variable on the host to the same shape (no code change).
export const APP_LATEST = {
  notes: [
    'Wallet X-ray, your wallet and its history open in one to three seconds instead of ten or more.',
    'Every loading screen now shows what it is doing: each step ticks off, transactions count up (6 of 15), and the seconds run.',
    'X-ray shows the balances as soon as they land; recent activity and profit fill in on their own. Wallets with hundreds of tokens show the largest 25 first, with Show more.',
    'History reads Solana\'s newer transaction format too; those used to show up as Other activity.',
    'Every buy, sell and swap is named whatever exchange ran it, with where it ran: Jupiter, DFlow, Meteora DLMM, Raydium, Orca, PumpSwap, Pump.fun and more.',
    'History also names fee shares, closed token accounts and bot trades, and warns about zero-value transfers and unrequested NFTs, which are usually scams.',
    'Token checks start the trial buy and sell and the copycat search at once, so the verdict comes sooner.',
    'If one Solana server is busy or blocked on your network, the next one is asked after 1.5 seconds instead of waiting.',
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
