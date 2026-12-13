import type { AuthorityHolder } from '@/features/scan/util/holder-kind'

import type { CgHolder, CgTxWindow } from './coingecko-types'
import type { MintExtensionFinding } from './read-mint-account'

export type { AuthorityHolder }
export type AuthorityState = 'active' | 'revoked' | 'unknown'

export type PoolSummary = {
  address: string
  name: string
  dex: string | null
  liquidityUsd: number | null
  volume24hUsd: number | null
  createdAt: string | null
  tokenIsBase: boolean
  change: { m5: number | null; h1: number | null; h6: number | null; h24: number | null }
  tx24h: CgTxWindow | null
}

export type JupiterFacts =
  | { status: 'ok'; roundTripPct: number; priceImpactPct: number | null; priceGapPct: number | null }
  | { status: 'no_buy_route' | 'no_sell_route' | 'not_applicable' | 'unavailable' }

export type LookalikeFacts =
  | {
      status: 'ok'
      listedTwin: { address: string; name: string } | null
      biggerCopy: { address: string; name: string; ratio: number } | null
      unlistedCopies: number
    }
  | { status: 'unavailable' }

export type TradeRow = {
  kind: 'buy' | 'sell'
  usd: number | null
  // Amount of this token bought or sold.
  tokenAmount: number | null
  wallet: string
  at: string
  txHash: string | null
  dex: string | null
}

export type TraderRow = { wallet: string; volumeUsd: number; buys: number; sells: number; netUsd: number }

export type TradeFacts = {
  count: number
  buyCount: number
  sellCount: number
  buyVolumeUsd: number
  sellVolumeUsd: number
  top3WalletSharePct: number
  bothSidesSharePct: number
  // Newest first.
  latest: TradeRow[]
  // Most active wallets across the trades read, by volume.
  topTraders: TraderRow[]
}

// Everything Mintseer learned about one token. Rules read only from here, so every check is traceable.
export type TokenFacts = {
  mint: string
  fetchedAt: number
  name: string
  symbol: string
  decimals: number | null
  imageUrl: string | null
  coingeckoCoinId: string | null
  // Dollar coins: big holders and buy/sell balance say nothing about them, so those checks do not apply.
  isStablecoin: boolean
  description: string | null
  priceUsd: number | null
  solPriceUsd: number | null
  marketCapUsd: number | null
  fdvUsd: number | null
  liquidityUsd: number | null
  volume24hUsd: number | null
  mainPool: PoolSummary | null
  pools: PoolSummary[]
  firstTradedAt: string | null
  security: {
    mintAuthority: AuthorityState
    freezeAuthority: AuthorityState
    // Who holds an active authority: an ordinary wallet key (a person can use it at will) or a program-derived
    // address (only a program's own rules can use it, as with staking rewards or a shared vault). Null when unknown.
    mintAuthorityBy: AuthorityHolder
    freezeAuthorityBy: AuthorityHolder
    authoritySource: 'chain' | 'coingecko' | 'none'
    program: 'spl-token' | 'token-2022' | 'other' | 'unknown'
    findings: MintExtensionFinding[] | null
    honeypot: 'yes' | 'no' | 'unknown'
  }
  trust: { gtScore: number | null; gtVerified: boolean | null }
  creator: { address: string | null; holdingPct: number | null }
  holders: {
    count: number | null
    distribution: { top10: number; from11to20: number | null; from21to40: number | null; rest: number | null } | null
    top: CgHolder[]
    change7dPct: number | null
    count7dAgo: number | null
  }
  trades: TradeFacts | null
  jupiter: JupiterFacts
  lookalikes: LookalikeFacts
  socials: { websites: string[]; twitter: string | null; telegram: string | null; discord: string | null }
  // Names of data sources that failed, so the report can say which checks ran without data.
  gaps: string[]
}
