// Official addresses of popular Solana apps. A site counts as verified only when its domain is on this list.
// Addresses that imitate one of these (a typo, an extra word, a brand name on a different domain) are
// flagged as lookalikes, the most common way wallets get drained.

export type SiteCategory = 'trade' | 'earn' | 'nfts' | 'wallets' | 'tools'

export type VerifiedSite = {
  name: string
  url: string
  note: string
  category: SiteCategory
  domains: string[]
  // Names a phishing site would borrow. Only distinctive names are also matched inside longer words.
  brands: string[]
  distinctive: boolean
}

export const CATEGORIES: { key: SiteCategory | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'trade', label: 'Trade' },
  { key: 'earn', label: 'Earn' },
  { key: 'nfts', label: 'NFTs' },
  { key: 'wallets', label: 'Wallets' },
  { key: 'tools', label: 'Tools' },
]

export const VERIFIED_SITES: VerifiedSite[] = [
  {
    brands: ['jupiter', 'jupag', 'jup'],
    category: 'trade',
    distinctive: true,
    domains: ['jup.ag'],
    name: 'Jupiter',
    note: 'Swap any Solana token',
    url: 'https://jup.ag',
  },
  {
    brands: ['raydium'],
    category: 'trade',
    distinctive: true,
    domains: ['raydium.io'],
    name: 'Raydium',
    note: 'Swap and pools',
    url: 'https://raydium.io/swap',
  },
  {
    brands: ['orca'],
    category: 'trade',
    distinctive: false,
    domains: ['orca.so'],
    name: 'Orca',
    note: 'Swap with low fees',
    url: 'https://www.orca.so',
  },
  {
    brands: ['meteora'],
    category: 'trade',
    distinctive: false,
    domains: ['meteora.ag'],
    name: 'Meteora',
    note: 'Pools and launches',
    url: 'https://app.meteora.ag',
  },
  {
    brands: ['pumpfun'],
    category: 'trade',
    distinctive: true,
    domains: ['pump.fun'],
    name: 'pump.fun',
    note: 'New launches, very risky',
    url: 'https://pump.fun',
  },
  {
    brands: ['drift'],
    category: 'trade',
    distinctive: false,
    domains: ['drift.trade'],
    name: 'Drift',
    note: 'Perpetual futures',
    url: 'https://app.drift.trade',
  },
  {
    brands: ['kamino'],
    category: 'earn',
    distinctive: true,
    domains: ['kamino.finance', 'kamino.com'],
    name: 'Kamino',
    note: 'Lend, borrow and earn',
    url: 'https://app.kamino.finance',
  },
  {
    brands: ['marginfi'],
    category: 'earn',
    distinctive: true,
    domains: ['marginfi.com'],
    name: 'marginfi',
    note: 'Lend and borrow',
    url: 'https://app.marginfi.com',
  },
  {
    brands: ['jito'],
    category: 'earn',
    distinctive: false,
    domains: ['jito.network'],
    name: 'Jito',
    note: 'Stake SOL as JitoSOL',
    url: 'https://www.jito.network/staking',
  },
  {
    brands: ['marinade'],
    category: 'earn',
    distinctive: false,
    domains: ['marinade.finance'],
    name: 'Marinade',
    note: 'Stake SOL',
    url: 'https://marinade.finance',
  },
  {
    brands: ['sanctum'],
    category: 'earn',
    distinctive: false,
    domains: ['sanctum.so'],
    name: 'Sanctum',
    note: 'Liquid staking',
    url: 'https://app.sanctum.so',
  },
  {
    brands: ['magiceden'],
    category: 'nfts',
    distinctive: true,
    domains: ['magiceden.io', 'magiceden.us'],
    name: 'Magic Eden',
    note: 'NFT market',
    url: 'https://magiceden.io',
  },
  {
    brands: ['tensor'],
    category: 'nfts',
    distinctive: false,
    domains: ['tensor.trade'],
    name: 'Tensor',
    note: 'NFT trading',
    url: 'https://www.tensor.trade',
  },
  {
    brands: ['phantom'],
    category: 'wallets',
    distinctive: true,
    domains: ['phantom.com', 'phantom.app'],
    name: 'Phantom',
    note: 'Wallet app',
    url: 'https://phantom.com',
  },
  {
    brands: ['solflare'],
    category: 'wallets',
    distinctive: true,
    domains: ['solflare.com'],
    name: 'Solflare',
    note: 'Wallet app',
    url: 'https://solflare.com',
  },
  {
    brands: ['backpack'],
    category: 'wallets',
    distinctive: false,
    domains: ['backpack.app', 'backpack.exchange'],
    name: 'Backpack',
    note: 'Wallet and exchange',
    url: 'https://backpack.app',
  },
  {
    brands: ['solanamobile', 'seeker'],
    category: 'wallets',
    distinctive: true,
    domains: ['solanamobile.com'],
    name: 'Solana Mobile',
    note: 'Seeker and the dApp Store',
    url: 'https://solanamobile.com',
  },
  {
    brands: ['solscan'],
    category: 'tools',
    distinctive: true,
    domains: ['solscan.io'],
    name: 'Solscan',
    note: 'Look up any address',
    url: 'https://solscan.io',
  },
  {
    brands: ['solana'],
    category: 'tools',
    distinctive: false,
    domains: ['solana.com'],
    name: 'Solana Explorer',
    note: 'Official explorer',
    url: 'https://explorer.solana.com',
  },
  {
    brands: ['coingecko'],
    category: 'tools',
    distinctive: true,
    domains: ['coingecko.com'],
    name: 'CoinGecko',
    note: 'Prices and market data',
    url: 'https://www.coingecko.com',
  },
  {
    brands: ['geckoterminal'],
    category: 'tools',
    distinctive: true,
    domains: ['geckoterminal.com'],
    name: 'GeckoTerminal',
    note: 'Live DEX charts',
    url: 'https://www.geckoterminal.com/solana/pools',
  },
  {
    brands: ['solanafaucet'],
    category: 'tools',
    distinctive: true,
    domains: ['faucet.solana.com'],
    name: 'Solana faucet',
    note: 'Free devnet SOL for testing',
    url: 'https://faucet.solana.com',
  },
  {
    brands: ['bonfida'],
    category: 'tools',
    distinctive: true,
    domains: ['sns.id', 'bonfida.org'],
    name: 'SNS',
    note: 'Solana names like .sol',
    url: 'https://www.sns.id',
  },
]

export type SiteCheck =
  | { kind: 'none' }
  | { kind: 'verified'; site: VerifiedSite }
  | { kind: 'lookalike'; site: VerifiedSite }
  | { kind: 'insecure' }
  // The address uses letters from another alphabet (punycode, xn--), the usual way to fake a familiar name.
  | { kind: 'unusual' }
  | { kind: 'unknown' }

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const saved = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1))
      previous = saved
    }
  }
  return row[b.length]
}

function hostMatches(host: string, domain: string) {
  return host === domain || host.endsWith(`.${domain}`)
}

export function findVerifiedSite(url: string | null): VerifiedSite | null {
  if (!url) return null
  try {
    const host = new URL(url).hostname.toLowerCase()
    // The most specific match wins: faucet.solana.com is the faucet, not the explorer.
    let best: { site: VerifiedSite; length: number } | null = null
    for (const site of VERIFIED_SITES) {
      for (const domain of site.domains) {
        if (hostMatches(host, domain) && (!best || domain.length > best.length)) best = { length: domain.length, site }
      }
    }
    return best?.site ?? null
  } catch {
    return null
  }
}

export function checkSite(url: string | null): SiteCheck {
  if (!url) return { kind: 'none' }
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { kind: 'unknown' }
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
  const verified = findVerifiedSite(url)
  if (verified) return { kind: 'verified', site: verified }

  const labels = host.split('.')
  if (labels.some((label) => label.startsWith('xn--'))) return { kind: 'unusual' }
  const squashed = labels.slice(0, -1).join('').replace(/[^a-z0-9]/g, '')
  const main = (labels.length > 1 ? labels[labels.length - 2] : labels[0]).replace(/[^a-z0-9]/g, '')
  // Big general sites never count as imitations.
  if (!/^(google|bing|duckduckgo|youtube|twitter|x|github|reddit|medium|wikipedia)$/.test(main)) {
    for (const site of VERIFIED_SITES) {
      for (const brand of site.brands) {
        // Typos are only matched for names that are not everyday words (drift, orca, tensor are).
        const typo =
          site.distinctive &&
          brand.length >= 5 &&
          main !== brand &&
          editDistance(main, brand) <= (brand.length >= 7 ? 2 : 1)
        const borrowed = labels.slice(0, -1).some((label) => label.replace(/[^a-z0-9]/g, '') === brand)
        const embedded = site.distinctive && brand.length >= 5 && squashed.includes(brand)
        if (typo || borrowed || embedded) return { kind: 'lookalike', site }
      }
    }
  }
  if (parsed.protocol === 'http:') return { kind: 'insecure' }
  return { kind: 'unknown' }
}

export function siteIcon(url: string): string | null {
  try {
    return `https://www.google.com/s2/favicons?sz=128&domain=${new URL(url).hostname}`
  } catch {
    return null
  }
}

// The warning shown before connecting or signing on a risky site, or null when the site is not risky.
export function siteWarning(check: SiteCheck, host: string): { title: string; body: string; signBody: string } | null {
  if (check.kind === 'lookalike') {
    return {
      body: `The real ${check.site.name} is ${check.site.domains[0]}. Sites like this one are made to drain wallets.`,
      signBody: `${host} pretends to be ${check.site.name} (the real one is ${check.site.domains[0]}). Signing here can empty your wallet.`,
      title: `This is not ${check.site.name}`,
    }
  }
  if (check.kind === 'unusual') {
    return {
      body: `${host} is written with letters from another alphabet. Fake sites use them to look like real ones.`,
      signBody: `${host} is written with letters from another alphabet, a common trick of fake sites. Signing here can empty your wallet.`,
      title: 'Unusual address',
    }
  }
  if (check.kind === 'insecure') {
    return {
      body: 'The connection to this site is not encrypted. Others on the network could change what you sign.',
      signBody: 'The connection is not encrypted, so what you sign could be changed on the way.',
      title: 'This site is not secure',
    }
  }
  return null
}
