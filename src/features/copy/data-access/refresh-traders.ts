import { apiGet } from '@/features/api/api-client'
import type { CgList, CgTokenAttributes } from '@/features/scan/data-access/coingecko-types'
import { formatUsdWords, toNumber } from '@/features/scan/util/format'
import { sendTokenAlert } from '@/features/watch/data-access/alerts'
import { cacheWidgetLogos } from '@/features/watch/widget/widget-logos'

import { getTraders, saveTraders, type TraderItem, type TraderTrade } from './traders-store'

type RawTrade = {
  attributes: {
    tx_hash: string
    kind: string
    block_timestamp: string
    from_token_address: string
    to_token_address: string
    volume_in_usd: string | null
    is_anomalous?: boolean
  }
}

// Money a trader pays with or cashes out to. A swap into one of these is a sale of the other side.
const QUOTES = new Set([
  'So11111111111111111111111111111111111111112',
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
])

// Which token the trade was really about, and whether the trader got into it or out of it.
function reading(raw: RawTrade['attributes']): { kind: 'buy' | 'sell'; mint: string } | null {
  const from = raw.from_token_address
  const to = raw.to_token_address
  if (!from || !to) return null
  if (QUOTES.has(from) && !QUOTES.has(to)) return { kind: 'buy', mint: to }
  if (QUOTES.has(to) && !QUOTES.has(from)) return { kind: 'sell', mint: from }
  if (QUOTES.has(from) && QUOTES.has(to)) return null
  return { kind: 'buy', mint: to }
}

async function symbolsFor(mints: string[]): Promise<Map<string, { symbol: string; image: string | null }>> {
  const out = new Map<string, { symbol: string; image: string | null }>()
  const unique = [...new Set(mints)].slice(0, 30)
  if (!unique.length) return out
  const doc = await apiGet<CgList<CgTokenAttributes>>(
    `/v1/cg/onchain/networks/solana/tokens/multi/${unique.join(',')}`,
  ).catch(() => null)
  for (const t of doc?.data ?? []) out.set(t.attributes.address, { image: t.attributes.image_url, symbol: t.attributes.symbol })
  return out
}

export async function fetchTraderTrades(address: string): Promise<{ kind: 'buy' | 'sell'; mint: string; tx: string; usd: number; at: number }[]> {
  const doc = await apiGet<{ data?: RawTrade[] }>(`/v1/cg/onchain/networks/solana/wallets/${address}/trades`, { per_page: 20 })
  const trades = []
  for (const row of doc?.data ?? []) {
    const a = row.attributes
    const read = reading(a)
    const at = Date.parse(a.block_timestamp)
    if (!read || a.is_anomalous || !Number.isFinite(at)) continue
    trades.push({ ...read, at, tx: a.tx_hash, usd: toNumber(a.volume_in_usd) ?? 0 })
  }
  return trades.sort((x, y) => y.at - x.at)
}

// Checks every followed trader once. A trade newer than the last one seen is new: it joins the trader's recent
// list and, when it passes the trader's filters, becomes an alert that opens the token so the user can copy it.
export async function refreshTraders({ notify }: { notify: boolean }): Promise<{ alerts: number; items: TraderItem[] }> {
  const items = getTraders()
  if (!items.length) return { alerts: 0, items }
  const fetched = await Promise.all(items.map((t) => fetchTraderTrades(t.address).catch(() => null)))
  const names = await symbolsFor(fetched.flatMap((list) => (list ?? []).slice(0, 6).map((t) => t.mint)))
  void cacheWidgetLogos([...names].map(([mint, v]) => ({ imageUrl: v.image, mint }))).catch(() => undefined)

  let alerts = 0
  const next: TraderItem[] = []
  for (const [index, trader] of items.entries()) {
    const trades = fetched[index]
    if (!trades) {
      next.push(trader)
      continue
    }
    const named: TraderTrade[] = trades.slice(0, 6).map((t) => ({ ...t, symbol: names.get(t.mint)?.symbol ?? 'a token' }))
    // The first check only sets the starting line, so following someone does not replay their old trades.
    const fresh = trader.lastTradeAt === undefined ? [] : named.filter((t) => t.at > (trader.lastTradeAt ?? 0))
    if (notify && trader.alerts) {
      const wanted = fresh.filter((t) => t.usd >= trader.minUsd && (trader.kinds === 'both' || trader.kinds === t.kind))
      for (const trade of wanted.slice(0, 2)) {
        alerts += 1
        await sendTokenAlert({
          body: `${formatUsdWords(trade.usd)} ${trade.kind === 'buy' ? 'into' : 'out of'} ${trade.symbol}. Tap to check the token before you copy the trade.`,
          mint: trade.mint,
          title: `${trader.label} ${trade.kind === 'buy' ? 'bought' : 'sold'} ${trade.symbol}`,
        }).catch(() => undefined)
      }
    }
    next.push({ ...trader, lastTradeAt: Math.max(trader.lastTradeAt ?? 0, named[0]?.at ?? 0), recent: named.slice(0, 5) })
  }
  saveTraders(next)
  return { alerts, items: next }
}
