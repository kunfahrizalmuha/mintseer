import { apiGet } from '@/features/api/api-client'
import { solanaRpc } from '@/features/api/solana-rpc'
import type { CgList, CgPoolAttributes, CgTokenAttributes } from '@/features/scan/data-access/coingecko-types'
import { formatPercent, formatPrice, formatSignedPercent, formatUsdWords, toNumber } from '@/features/scan/util/format'

import { sendTokenAlert } from './alerts'
import { cacheWidgetLogos } from '@/features/watch/widget/widget-logos'

import { getWatchlist, saveWatchlist, type WatchItem } from './watchlist-store'

const PRICE_ALERT_PCT = 10
const LIQUIDITY_DROP_PCT = 25

export type TokenAlert = { mint: string; title: string; body: string }

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

// One Solana call for every watched mint: who can still mint or freeze it right now.
async function readAuthorities(mints: string[]): Promise<Map<string, { mint: boolean; freeze: boolean }>> {
  const result = new Map<string, { mint: boolean; freeze: boolean }>()
  try {
    const accounts = await solanaRpc<{
      value: ({
        data: { parsed?: { info?: { mintAuthority?: string | null; freezeAuthority?: string | null } } }
      } | null)[]
    }>('getMultipleAccounts', [mints, { encoding: 'jsonParsed' }], { network: 'mainnet' })
    accounts?.value.forEach((account, index) => {
      const info = account?.data?.parsed?.info
      if (info && mints[index])
        result.set(mints[index], { freeze: Boolean(info.freezeAuthority), mint: Boolean(info.mintAuthority) })
    })
  } catch {
    // Authority checks are skipped this round; prices still refresh.
  }
  return result
}

function alertsFor(
  item: WatchItem,
  price: number | null,
  liquidity: number | null,
  auth?: { mint: boolean; freeze: boolean },
  cap: number | null = null,
) {
  const alerts: TokenAlert[] = []
  if (item.snoozedUntil && item.snoozedUntil > Date.now()) return alerts
  const t = item.targets
  if (price !== null && t?.above && price >= t.above) {
    alerts.push({
      body: `${item.symbol} is now ${formatPrice(price)}, above your target of ${formatPrice(t.above)}.`,
      mint: item.mint,
      title: `${item.symbol} hit your target`,
    })
  }
  if (price !== null && t?.below && price <= t.below) {
    alerts.push({
      body: `${item.symbol} is now ${formatPrice(price)}, below your floor of ${formatPrice(t.below)}.`,
      mint: item.mint,
      title: `${item.symbol} fell below your floor`,
    })
  }
  if (cap !== null && t?.capAbove && cap >= t.capAbove) {
    alerts.push({
      body: `${item.symbol}'s market cap is now ${formatUsdWords(cap)}, above your target of ${formatUsdWords(t.capAbove)}.`,
      mint: item.mint,
      title: `${item.symbol} market cap hit your target`,
    })
  }
  if (cap !== null && t?.capBelow && cap <= t.capBelow) {
    alerts.push({
      body: `${item.symbol}'s market cap is now ${formatUsdWords(cap)}, below your floor of ${formatUsdWords(t.capBelow)}.`,
      mint: item.mint,
      title: `${item.symbol} market cap fell below your floor`,
    })
  }
  const base = item.alertBase
  const s = item.symbol
  if (auth && auth.mint && !base.mintActive) {
    alerts.push({
      body: `Someone can create more ${s} again. Check it before you hold more.`,
      mint: item.mint,
      title: `${s}: new tokens can be printed`,
    })
  }
  if (auth && auth.freeze && !base.freezeActive) {
    alerts.push({
      body: `${s}'s maker can now freeze it in wallets.`,
      mint: item.mint,
      title: `${s}: freezing switched on`,
    })
  }
  if (price !== null && base.priceUsd) {
    const move = ((price - base.priceUsd) / base.priceUsd) * 100
    const wanted = item.move?.direction ?? 'both'
    const rightWay = wanted === 'both' || (wanted === 'up' ? move > 0 : move < 0)
    if (rightWay && Math.abs(move) >= (item.move?.pct ?? PRICE_ALERT_PCT)) {
      alerts.push({
        body: `${s} is ${move > 0 ? 'up' : 'down'} ${formatPercent(Math.abs(move))} to ${formatPrice(price)} since your last alert.`,
        mint: item.mint,
        title: `${s} ${move > 0 ? 'rose' : 'fell'} ${formatPercent(Math.abs(move), 0)}`,
      })
    }
  }
  if (liquidity !== null && base.liquidityUsd) {
    const drop = ((base.liquidityUsd - liquidity) / base.liquidityUsd) * 100
    if (drop >= LIQUIDITY_DROP_PCT) {
      alerts.push({
        body: `Money in ${s}'s pools fell ${formatPercent(drop, 0)} to ${formatUsdWords(liquidity)}. Selling gets harder.`,
        mint: item.mint,
        title: `${s}: pool money dropped`,
      })
    }
  }
  return alerts
}

// Refreshes every watched token with one CoinGecko call per 30 tokens plus one Solana call,
// fires alerts for big moves, and resets each alert baseline after it fires.
export async function refreshWatchlist({
  notify,
}: {
  notify: boolean
}): Promise<{ alerts: TokenAlert[]; items: WatchItem[] }> {
  const items = getWatchlist()
  if (!items.length) return { alerts: [], items }

  const mints = items.map((x) => x.mint)
  const [docs, authorities] = await Promise.all([
    Promise.all(
      chunks(mints, 30).map((group) =>
        apiGet<CgList<CgTokenAttributes, CgPoolAttributes>>(
          `/v1/cg/onchain/networks/solana/tokens/multi/${group.join(',')}`,
          {
            include: 'top_pools',
          },
        ),
      ),
    ),
    readAuthorities(mints),
  ])

  const tokens = new Map<
    string,
    { price: number | null; liquidity: number | null; change24h: number | null; cap: number | null }
  >()
  for (const doc of docs) {
    const pools = new Map((doc?.included ?? []).map((pool) => [pool.id, pool.attributes]))
    for (const token of doc?.data ?? []) {
      const a = token.attributes
      const topPoolId = (token.relationships?.top_pools?.data as { id: string }[] | undefined)?.[0]?.id
      const topPool = topPoolId ? pools.get(topPoolId) : undefined
      tokens.set(a.address, {
        cap: toNumber(a.market_cap_usd) ?? toNumber(a.fdv_usd),
        change24h: toNumber(topPool?.price_change_percentage?.h24),
        liquidity: toNumber(a.total_reserve_in_usd),
        price: toNumber(a.price_usd),
      })
    }
  }

  const alerts: TokenAlert[] = []
  const now = Date.now()
  const next = items.map((item) => {
    const t = tokens.get(item.mint)
    if (!t) return item
    const auth = authorities.get(item.mint)
    const found = alertsFor(item, t.price, t.liquidity, auth, t.cap)
    alerts.push(...found)
    // The regular price update the user asked for, at most once per chosen interval.
    const every = item.updateEveryMin ?? 0
    const muted = Boolean(item.snoozedUntil && item.snoozedUntil > now)
    const updateDue = every > 0 && !muted && t.price !== null && now - (item.lastUpdateAt ?? 0) >= every * 60_000 - 30_000
    if (updateDue) {
      alerts.push({
        body: `${formatPrice(t.price)}, ${formatSignedPercent(t.change24h)} in 24 hours${t.cap ? `. Market cap ${formatUsdWords(t.cap)}` : ''}.`,
        mint: item.mint,
        title: `${item.symbol} price update`,
      })
    }
    const hitCapAbove = t.cap !== null && Boolean(item.targets?.capAbove) && t.cap >= (item.targets?.capAbove ?? Infinity)
    const hitCapBelow = t.cap !== null && Boolean(item.targets?.capBelow) && t.cap <= (item.targets?.capBelow ?? -Infinity)
    const hitAbove = t.price !== null && Boolean(item.targets?.above) && t.price >= (item.targets?.above ?? Infinity)
    const hitBelow = t.price !== null && Boolean(item.targets?.below) && t.price <= (item.targets?.below ?? -Infinity)
    return {
      ...item,
      // A target fires once, then clears.
      targets: item.targets
        ? {
            above: hitAbove ? null : item.targets.above,
            below: hitBelow ? null : item.targets.below,
            capAbove: hitCapAbove ? null : item.targets.capAbove,
            capBelow: hitCapBelow ? null : item.targets.capBelow,
          }
        : undefined,
      alertBase: found.length
        ? {
            freezeActive: auth?.freeze ?? item.alertBase.freezeActive,
            liquidityUsd: t.liquidity,
            mintActive: auth?.mint ?? item.alertBase.mintActive,
            priceUsd: t.price,
          }
        : item.alertBase,
      last: { change24h: t.change24h, liquidityUsd: t.liquidity, marketCapUsd: t.cap, priceUsd: t.price, updatedAt: now },
      lastUpdateAt: updateDue ? now : item.lastUpdateAt,
    }
  })
  // Widgets draw a sparkline and a logo for the first tokens; both are refreshed at most every half hour.
  const due = next.slice(0, 6).filter((item) => now - (item.sparkAt ?? 0) > 30 * 60_000)
  const sparks = await Promise.all(
    due.map((item) =>
      apiGet<{ data?: { attributes?: { ohlcv_list?: number[][] } } }>(
        `/v1/cg/onchain/networks/solana/tokens/${item.mint}/ohlcv/hour`,
        { aggregate: 1, limit: 24 },
      )
        .then((doc) => (doc?.data?.attributes?.ohlcv_list ?? []).map((row) => row[4]).reverse())
        .catch(() => null),
    ),
  )
  due.forEach((item, index) => {
    const spark = sparks[index]
    if (spark && spark.length >= 4) {
      const target = next.find((x) => x.mint === item.mint)
      if (target) Object.assign(target, { spark, sparkAt: now })
    }
  })
  await cacheWidgetLogos(next.map((item) => ({ imageUrl: item.imageUrl, mint: item.mint }))).catch(() => undefined)
  saveWatchlist(next)

  if (notify) {
    for (const alert of alerts.slice(0, 8)) await sendTokenAlert(alert).catch(() => undefined)
  }
  return { alerts, items: next }
}
