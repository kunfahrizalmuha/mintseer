import { hostOf } from './browser-store'

// What to do when a page tries to leave for a wallet. dApps show "Phantom", "Solflare" and similar buttons; in a
// phone browser those either open the wallet app (universal links and app schemes) or, when the wallet is not
// injected into the page, send the user to a download page. Inside Mintseer the first kind goes to the wallet
// app, and the second kind offers the two ways that actually work: connect with Mintseer (which asks the
// installed wallet through Mobile Wallet Adapter) or open the same page in the wallet's own browser.

export type WalletApp = { name: string; hosts: string[]; browse: (pageUrl: string) => string }

export const WALLET_APPS: WalletApp[] = [
  {
    browse: (u) => `https://phantom.app/ul/browse/${encodeURIComponent(u)}?ref=${encodeURIComponent(refOf(u))}`,
    hosts: ['phantom.app', 'phantom.com'],
    name: 'Phantom',
  },
  {
    browse: (u) => `https://solflare.com/ul/v1/browse/${encodeURIComponent(u)}?ref=${encodeURIComponent(refOf(u))}`,
    hosts: ['solflare.com'],
    name: 'Solflare',
  },
  {
    browse: (u) => `https://backpack.app/ul/v1/browse/${encodeURIComponent(u)}?ref=${encodeURIComponent(refOf(u))}`,
    hosts: ['backpack.app'],
    name: 'Backpack',
  },
]

function refOf(url: string) {
  try {
    return new URL(url).origin
  } catch {
    return url
  }
}

const PAGE_SCHEMES = /^(https?|about|data|blob):/i
const NEVER_OPEN = /^(javascript|file|content):/i

export type LinkAction =
  | { kind: 'load' }
  | { kind: 'block' }
  // Hand the address to Android, which opens the app that owns it.
  | { kind: 'open-app'; url: string; fallback: string | null }
  // A wallet's download or home page, opened from a dApp.
  | { kind: 'wallet-page'; app: WalletApp }

// Turns an Android intent: link into the address its app understands.
function fromIntent(url: string): { url: string | null; fallback: string | null } {
  const match = /^intent:\/\/([^#]*)#Intent;(.*)end;?$/i.exec(url)
  if (!match) return { fallback: null, url: null }
  const extras = new Map(
    match[2]
      .split(';')
      .filter(Boolean)
      .map((part) => {
        const at = part.indexOf('=')
        return [part.slice(0, at), decodeURIComponent(part.slice(at + 1))] as const
      }),
  )
  const scheme = extras.get('scheme')
  const fallback = extras.get('S.browser_fallback_url') ?? null
  return { fallback: fallback && /^https:/i.test(fallback) ? fallback : null, url: scheme ? `${scheme}://${match[1]}` : null }
}

export function classifyNavigation(target: string, currentUrl: string | null): LinkAction {
  if (/^intent:/i.test(target)) {
    const parsed = fromIntent(target)
    return parsed.url ? { fallback: parsed.fallback, kind: 'open-app', url: parsed.url } : parsed.fallback
      ? { fallback: null, kind: 'open-app', url: parsed.fallback }
      : { kind: 'block' }
  }
  if (NEVER_OPEN.test(target)) return { kind: 'block' }
  if (!PAGE_SCHEMES.test(target)) return { fallback: null, kind: 'open-app', url: target }

  const host = hostOf(target)
  const app = WALLET_APPS.find((w) => w.hosts.includes(host))
  if (!app) return { kind: 'load' }
  let path = '/'
  try {
    path = new URL(target).pathname
  } catch {
    // Keep the root path.
  }
  // Universal links (phantom.app/ul/...) belong to the wallet app.
  if (path.startsWith('/ul/')) return { fallback: null, kind: 'open-app', url: target }
  // Opening the wallet's own site from a dApp means the dApp wanted that wallet and did not find it in the page.
  const fromDapp = Boolean(currentUrl) && !app.hosts.includes(hostOf(currentUrl))
  return fromDapp ? { app, kind: 'wallet-page' } : { kind: 'load' }
}
