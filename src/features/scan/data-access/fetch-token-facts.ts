import { ApiError, apiGet } from '@/features/api/api-client'
import { startProgress } from '@/features/shell/data-access/load-progress'
import { holderKind } from '@/features/scan/util/holder-kind'
import { toNumber } from '@/features/scan/util/format'

import type {
  CgDexAttributes,
  CgDocument,
  CgHoldersChartAttributes,
  CgList,
  CgPoolAttributes,
  CgSearchTokenAttributes,
  CgSimplePriceAttributes,
  CgTokenAttributes,
  CgTokenInfoAttributes,
  CgTopHoldersAttributes,
  CgTradeAttributes,
} from './coingecko-types'
import { readMintAccount, type MintAccount } from './read-mint-account'
import type {
  AuthorityState,
  JupiterFacts,
  LookalikeFacts,
  PoolSummary,
  TokenFacts,
  TradeFacts,
} from './token-facts'

export const WSOL_MINT = 'So11111111111111111111111111111111111111112'
const KNOWN_STABLECOINS = new Set([
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', // PYUSD
])

function looksLikeStablecoin(mint: string, symbol: string, listed: boolean, priceUsd: number | null): boolean {
  if (KNOWN_STABLECOINS.has(mint)) return true
  return listed && /usd/i.test(symbol) && priceUsd !== null && Math.abs(priceUsd - 1) < 0.03
}

function sum(values: (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null)
  return known.length ? known.reduce((a, b) => a + b, 0) : null
}
const LAMPORTS_PER_SOL = 1_000_000_000
const CG = '/v1/cg/onchain'
const REAL_LIQUIDITY_USD = 1_000

export class TokenNotFoundError extends Error {
  constructor() {
    super('CoinGecko has no Solana token at this address. Check the address, or the token may be too new to be listed.')
    this.name = 'TokenNotFoundError'
  }
}

type JupQuote = { outAmount?: string; priceImpactPct?: string; error?: string; errorCode?: string }

async function settle<T>(promise: Promise<T>, gap: string, gaps: string[]): Promise<T | null> {
  try {
    return await promise
  } catch (error) {
    if (error instanceof ApiError && error.code === 'rate_limited') throw error
    gaps.push(gap)
    return null
  }
}

function authorityFromCoingecko(flag: string | null | undefined): AuthorityState {
  if (flag === 'no') return 'revoked'
  if (flag === 'yes') return 'active'
  return 'unknown'
}

function honeypotFrom(flag: string | boolean | null | undefined): 'yes' | 'no' | 'unknown' {
  if (flag === true || flag === 'yes') return 'yes'
  if (flag === false || flag === 'no') return 'no'
  return 'unknown'
}

function toPool(
  pool: { id: string; attributes: CgPoolAttributes; relationships?: Record<string, { data: unknown }> },
  mint: string,
  dexNames: Map<string, string>,
): PoolSummary {
  const a = pool.attributes
  const rel = pool.relationships ?? {}
  const baseId = (rel.base_token?.data as { id?: string } | null)?.id
  const dexId = (rel.dex?.data as { id?: string } | null)?.id ?? null
  const change = a.price_change_percentage ?? {}
  return {
    address: a.address,
    change: {
      h1: toNumber(change.h1),
      h24: toNumber(change.h24),
      h6: toNumber(change.h6),
      m5: toNumber(change.m5),
    },
    createdAt: a.pool_created_at,
    dex: dexId ? (dexNames.get(dexId) ?? dexId) : null,
    liquidityUsd: toNumber(a.reserve_in_usd),
    name: a.name,
    tokenIsBase: baseId === `solana_${mint}`,
    tx24h: a.transactions?.h24 ?? null,
    volume24hUsd: toNumber(a.volume_usd?.h24),
  }
}

const LATEST_TRADES = 25
const TOP_TRADERS = 8

export function summarizeTrades(trades: CgTradeAttributes[]): TradeFacts | null {
  if (trades.length === 0) return null
  const byWallet = new Map<string, { volume: number; buys: number; sells: number; net: number }>()
  let buyVolumeUsd = 0
  let sellVolumeUsd = 0
  let buyCount = 0
  let sellCount = 0
  for (const trade of trades) {
    const volume = toNumber(trade.volume_in_usd) ?? 0
    const wallet = byWallet.get(trade.tx_from_address) ?? { buys: 0, net: 0, sells: 0, volume: 0 }
    wallet.volume += volume
    if (trade.kind === 'buy') {
      wallet.buys += 1
      wallet.net += volume
      buyVolumeUsd += volume
      buyCount += 1
    } else {
      wallet.sells += 1
      wallet.net -= volume
      sellVolumeUsd += volume
      sellCount += 1
    }
    byWallet.set(trade.tx_from_address, wallet)
  }
  const total = buyVolumeUsd + sellVolumeUsd
  const ranked = [...byWallet.entries()].sort((a, b) => b[1].volume - a[1].volume)
  const wallets = ranked.map(([, w]) => w)
  const top3 = wallets.slice(0, 3).reduce((sum, w) => sum + w.volume, 0)
  const bothSides = wallets.filter((w) => w.buys > 0 && w.sells > 0).reduce((sum, w) => sum + w.volume, 0)
  const latest = [...trades]
    .sort((a, b) => Date.parse(b.block_timestamp) - Date.parse(a.block_timestamp))
    .slice(0, LATEST_TRADES)
    .map((trade) => ({
      at: trade.block_timestamp,
      dex: trade.pool_dex ?? null,
      kind: trade.kind,
      // A buy receives this token; a sell gives it away.
      tokenAmount: toNumber((trade.kind === 'buy' ? trade.to_token_amount : trade.from_token_amount) ?? null),
      txHash: trade.tx_hash ?? null,
      usd: toNumber(trade.volume_in_usd),
      wallet: trade.tx_from_address,
    }))
  return {
    bothSidesSharePct: total > 0 ? (bothSides / total) * 100 : 0,
    buyCount,
    buyVolumeUsd,
    count: trades.length,
    latest,
    sellCount,
    sellVolumeUsd,
    top3WalletSharePct: total > 0 ? (top3 / total) * 100 : 0,
    topTraders: ranked.slice(0, TOP_TRADERS).map(([wallet, w]) => ({
      buys: w.buys,
      netUsd: w.net,
      sells: w.sells,
      volumeUsd: w.volume,
      wallet,
    })),
  }
}

export function holderChange7d(list: [string, number | string][]): { change: number | null; before: number | null } {
  const points = list
    .map(([time, count]) => ({ count: Number(count), time: new Date(time).getTime() }))
    .filter((p) => Number.isFinite(p.time) && Number.isFinite(p.count) && p.count > 0)
    .sort((a, b) => a.time - b.time)
  const last = points.at(-1)
  if (!last) return { before: null, change: null }
  const target = last.time - 7 * 24 * 3600 * 1000
  const before = points.filter((p) => p.time <= target).at(-1)
  if (!before) return { before: null, change: null }
  return { before: before.count, change: ((last.count - before.count) / before.count) * 100 }
}

type Pricing = { decimals: number | null; priceUsd: number | null; solPriceUsd: number | null }

// The two quotes need nothing from the other facts, so they start with them; the price gap is worked out once the
// token's price and decimals are known.
async function fetchJupiter(mint: string, pricing: Promise<Pricing>): Promise<JupiterFacts> {
  if (mint === WSOL_MINT) return { status: 'not_applicable' }
  const quote = (params: Record<string, string | number>) =>
    apiGet<JupQuote>('/v1/jup/quote', { ...params, slippageBps: 300 }, { allowStatuses: [400] })

  const buy = await quote({ amount: LAMPORTS_PER_SOL, inputMint: WSOL_MINT, outputMint: mint })
  if (!buy?.outAmount || buy.error) return { status: 'no_buy_route' }
  const sell = await quote({ amount: buy.outAmount, inputMint: mint, outputMint: WSOL_MINT })
  if (!sell?.outAmount || sell.error) return { status: 'no_sell_route' }

  const { decimals, priceUsd, solPriceUsd } = await pricing
  const roundTripPct = (1 - Number(sell.outAmount) / LAMPORTS_PER_SOL) * 100
  const impact = toNumber(buy.priceImpactPct)
  let priceGapPct: number | null = null
  if (decimals !== null && priceUsd && solPriceUsd) {
    const tokensOut = Number(buy.outAmount) / 10 ** decimals
    if (tokensOut > 0) priceGapPct = ((solPriceUsd / tokensOut - priceUsd) / priceUsd) * 100
  }
  return { priceGapPct, priceImpactPct: impact === null ? null : impact * 100, roundTripPct, status: 'ok' }
}

type PoolSearch = CgList<CgPoolAttributes, CgSearchTokenAttributes> | null

function searchSameSymbol(symbol: string): Promise<PoolSearch> {
  return apiGet<CgList<CgPoolAttributes, CgSearchTokenAttributes>>(`${CG}/search/pools`, {
    include: 'base_token',
    network: 'solana',
    query: symbol,
  })
}

function readLookalikes(
  search: PoolSearch,
  mint: string,
  symbol: string,
  coingeckoCoinId: string | null,
  liquidityUsd: number | null,
): LookalikeFacts {
  const wanted = symbol.trim().toLowerCase()
  const others = (search?.included ?? []).filter(
    (item) =>
      item.type === 'token' &&
      item.attributes?.symbol?.trim().toLowerCase() === wanted &&
      item.attributes.address !== mint,
  )
  const liquidityById = new Map<string, number>()
  for (const pool of search?.data ?? []) {
    const baseId = (pool.relationships?.base_token?.data as { id?: string } | null)?.id
    if (baseId)
      liquidityById.set(baseId, (liquidityById.get(baseId) ?? 0) + (toNumber(pool.attributes?.reserve_in_usd) ?? 0))
  }

  const isListed = Boolean(coingeckoCoinId)
  const listed = others.find((token) => token.attributes.coingecko_coin_id)
  let biggerCopy: { address: string; name: string; ratio: number } | null = null
  if (!isListed && liquidityUsd && liquidityUsd > 0) {
    for (const token of others) {
      const ratio = (liquidityById.get(token.id) ?? 0) / liquidityUsd
      if (ratio >= 10 && (!biggerCopy || ratio > biggerCopy.ratio)) {
        biggerCopy = { address: token.attributes.address, name: token.attributes.name, ratio }
      }
    }
  }
  return {
    biggerCopy,
    listedTwin: !isListed && listed ? { address: listed.attributes.address, name: listed.attributes.name } : null,
    status: 'ok',
    unlistedCopies: others.filter((token) => !token.attributes.coingecko_coin_id).length,
  }
}

function securityFrom(chain: MintAccount | null, info: CgTokenInfoAttributes | null): TokenFacts['security'] {
  const honeypot = honeypotFrom(info?.is_honeypot)
  if (chain) {
    return {
      authoritySource: 'chain',
      findings: chain.findings,
      freezeAuthority: chain.freezeAuthority ? 'active' : 'revoked',
      freezeAuthorityBy: holderKind(chain.freezeAuthority),
      honeypot,
      mintAuthority: chain.mintAuthority ? 'active' : 'revoked',
      mintAuthorityBy: holderKind(chain.mintAuthority),
      program: chain.program,
    }
  }
  const mintAuthority = authorityFromCoingecko(info?.mint_authority)
  const freezeAuthority = authorityFromCoingecko(info?.freeze_authority)
  const known = mintAuthority !== 'unknown' || freezeAuthority !== 'unknown'
  return {
    authoritySource: known ? 'coingecko' : 'none',
    findings: null,
    freezeAuthority,
    // CoinGecko only says yes or no, not who holds the power.
    freezeAuthorityBy: null,
    honeypot,
    mintAuthority,
    mintAuthorityBy: null,
    program: 'unknown',
  }
}

export const tokenProgressKey = (mint: string) => `token:${mint}`

export async function fetchTokenFacts(mint: string, options: { rpcUrl?: string } = {}): Promise<TokenFacts> {
  const progress = startProgress(tokenProgressKey(mint))
  const gaps: string[] = []
  const tokenPath = `${CG}/networks/solana/tokens/${mint}`
  const afterAll = (step: string, requests: Promise<unknown>[]) =>
    void Promise.allSettled(requests).then(() => progress.done(step))

  const tokenRequest = apiGet<CgDocument<CgTokenAttributes>>(tokenPath, {}, { allowNotFound: true })
  const requests = [
    tokenRequest,
    settle(apiGet<CgDocument<CgTokenInfoAttributes>>(`${tokenPath}/info`), 'token info', gaps),
    settle(
      apiGet<CgList<CgPoolAttributes, CgDexAttributes>>(`${tokenPath}/pools`, { include: 'dex', page: 1 }),
      'pools',
      gaps,
    ),
    settle(
      apiGet<CgDocument<CgTopHoldersAttributes>>(`${tokenPath}/top_holders`, { holders: 10 }),
      'top holders',
      gaps,
    ),
    settle(
      apiGet<CgDocument<CgHoldersChartAttributes>>(`${tokenPath}/holders_chart`, { days: 30 }),
      'holder history',
      gaps,
    ),
    settle(apiGet<CgList<CgTradeAttributes>>(`${tokenPath}/trades`), 'recent trades', gaps),
    settle(
      apiGet<CgDocument<CgSimplePriceAttributes>>(`${CG}/simple/networks/solana/token_price/${mint},${WSOL_MINT}`),
      'prices',
      gaps,
    ),
    readMintAccount(mint, options.rpcUrl),
  ] as const
  afterAll('market', [requests[0], requests[6]])
  afterAll('chain', [requests[7]])
  afterAll('holders', [requests[1], requests[3], requests[4]])
  afterAll('pools', [requests[2], requests[5]])

  // The trial buy and sell and the copycat name search start now rather than after everything above.
  let setPricing: (pricing: Pricing) => void = () => undefined
  const pricing = new Promise<Pricing>((resolve) => (setPricing = resolve))
  const jupiterRequest = fetchJupiter(mint, pricing).catch((): JupiterFacts => {
    gaps.push('swap quotes')
    return { status: 'unavailable' }
  })
  const searchRequest: Promise<PoolSearch | 'failed'> = tokenRequest.then(
    (doc) => (doc?.data?.attributes?.symbol ? searchSameSymbol(doc.data.attributes.symbol) : null),
  ).catch(() => 'failed' as const)
  afterAll('jupiter', [jupiterRequest])
  afterAll('names', [searchRequest])

  const stage = await Promise.all(requests).catch((error: unknown) => {
    // The quotes are waiting for a price that will not come; let them finish.
    setPricing({ decimals: null, priceUsd: null, solPriceUsd: null })
    throw error
  })
  const [tokenDoc, info, poolsDoc, holdersDoc, chartDoc, tradesDoc, pricesDoc, chain] = stage

  const t = tokenDoc?.data?.attributes
  if (!t) {
    setPricing({ decimals: null, priceUsd: null, solPriceUsd: null })
    throw new TokenNotFoundError()
  }
  if (!chain) gaps.push('Solana mint account')

  const i = info?.data?.attributes ?? null
  const prices = pricesDoc?.data?.attributes?.token_prices ?? {}
  const priceUsd = toNumber(prices[mint]) ?? toNumber(t.price_usd)
  const solPriceUsd = toNumber(prices[WSOL_MINT])
  const decimals = chain?.decimals ?? t.decimals ?? null

  const dexNames = new Map<string, string>()
  for (const item of poolsDoc?.included ?? []) {
    if (item.type === 'dex' && item.attributes?.name) dexNames.set(item.id, item.attributes.name)
  }
  const pools = (poolsDoc?.data ?? [])
    .filter((pool) => Boolean(pool?.attributes))
    .map((pool) => toPool(pool, mint, dexNames))
    .sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0))
  const mainPool = pools.find((pool) => pool.tokenIsBase) ?? pools[0] ?? null
  // Brand-new tokens often have no token-level totals yet, while their pools already report them.
  const liquidityUsd = toNumber(t.total_reserve_in_usd) ?? sum(pools.map((pool) => pool.liquidityUsd))
  const volume24hUsd = toNumber(t.volume_usd?.h24) ?? sum(pools.map((pool) => pool.volume24hUsd))
  const coingeckoCoinId = t.coingecko_coin_id ?? i?.coingecko_coin_id ?? null
  const realPools = pools.filter((pool) => (pool.liquidityUsd ?? 0) >= REAL_LIQUIDITY_USD)
  const firstTradedAt =
    (realPools.length ? realPools : pools)
      .map((pool) => pool.createdAt)
      .filter((date): date is string => Boolean(date))
      .sort()[0] ?? null

  const distribution = i?.holders?.distribution_percentage
  const top10 = toNumber(distribution?.top_10)
  const chart = holderChange7d(chartDoc?.data?.attributes?.token_holders_list ?? [])

  setPricing({ decimals, priceUsd, solPriceUsd })
  const [jupiter, search] = await Promise.all([jupiterRequest, searchRequest])
  let lookalikes: LookalikeFacts
  if (search === 'failed') {
    gaps.push('name search')
    lookalikes = { status: 'unavailable' }
  } else {
    lookalikes = readLookalikes(search, mint, t.symbol, coingeckoCoinId, liquidityUsd)
  }

  return {
    coingeckoCoinId,
    creator: { address: i?.developer_address ?? null, holdingPct: toNumber(i?.developer_holding_percentage) },
    decimals,
    description: i?.description?.trim() || null,
    fdvUsd: toNumber(t.fdv_usd),
    fetchedAt: Date.now(),
    firstTradedAt,
    gaps,
    holders: {
      change7dPct: chart.change,
      count: i?.holders?.count ?? null,
      count7dAgo: chart.before,
      distribution:
        top10 === null
          ? null
          : {
              from11to20: toNumber(distribution?.['11_20']),
              from21to40: toNumber(distribution?.['21_40']),
              rest: toNumber(distribution?.rest),
              top10,
            },
      top: holdersDoc?.data?.attributes?.holders ?? [],
    },
    imageUrl: i?.image_url ?? t.image_url ?? null,
    isStablecoin: looksLikeStablecoin(mint, t.symbol, Boolean(coingeckoCoinId), priceUsd),
    jupiter,
    liquidityUsd,
    lookalikes,
    mainPool,
    marketCapUsd: toNumber(t.market_cap_usd),
    mint,
    name: t.name,
    pools,
    priceUsd,
    security: securityFrom(chain, i),
    socials: {
      discord: i?.discord_url ?? null,
      telegram: i?.telegram_handle ?? null,
      twitter: i?.twitter_handle ?? null,
      websites: (i?.websites ?? []).filter(Boolean),
    },
    solPriceUsd,
    symbol: t.symbol,
    trades: summarizeTrades(
      (tradesDoc?.data ?? []).map((trade) => trade?.attributes).filter((a): a is CgTradeAttributes => Boolean(a)),
    ),
    trust: { gtScore: i?.gt_score ?? null, gtVerified: i?.gt_verified ?? null },
    volume24hUsd,
  }
}
