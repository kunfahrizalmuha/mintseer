import { apiGet } from '@/features/api/api-client'
import { fetchPools } from '@/features/discover/discover-feature'
import { toNumber } from '@/features/scan/util/format'

type RawTrade = { attributes: { tx_from_address: string; kind: string; volume_in_usd: string | null; is_anomalous?: boolean } }

export type TopTrader = { address: string; volumeUsd: number; buys: number; sells: number; tokens: string[] }

// The busiest wallets right now: the recent trades of the five most-watched Solana tokens, added up per wallet.
export async function fetchTopTraders(): Promise<TopTrader[]> {
  const trending = (await fetchPools('trending_pools')).filter((row) => row.mint).slice(0, 5)
  const books = await Promise.all(
    trending.map((row) =>
      apiGet<{ data?: RawTrade[] }>(`/v1/cg/onchain/networks/solana/tokens/${row.mint}/trades`)
        .then((doc) => ({ rows: doc?.data ?? [], symbol: row.symbol }))
        .catch(() => ({ rows: [] as RawTrade[], symbol: row.symbol })),
    ),
  )
  const byWallet = new Map<string, TopTrader>()
  for (const book of books) {
    for (const { attributes: a } of book.rows) {
      if (a.is_anomalous || !a.tx_from_address) continue
      const entry = byWallet.get(a.tx_from_address) ?? { address: a.tx_from_address, buys: 0, sells: 0, tokens: [], volumeUsd: 0 }
      entry.volumeUsd += toNumber(a.volume_in_usd) ?? 0
      if (a.kind === 'buy') entry.buys += 1
      else entry.sells += 1
      if (!entry.tokens.includes(book.symbol)) entry.tokens.push(book.symbol)
      byWallet.set(a.tx_from_address, entry)
    }
  }
  return [...byWallet.values()]
    .filter((t) => t.buys + t.sells >= 2)
    .sort((a, b) => b.volumeUsd - a.volumeUsd)
    .slice(0, 12)
}
