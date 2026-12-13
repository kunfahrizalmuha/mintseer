import { apiGet } from '@/features/api/api-client'
import { solanaRpc } from '@/features/api/solana-rpc'
import type { CgList, CgTokenAttributes } from '@/features/scan/data-access/coingecko-types'
import { toNumber } from '@/features/scan/util/format'

// A wallet read straight from Solana, so it is right the moment a swap confirms. CoinGecko's wallet index trails
// the chain by minutes (a fresh buy was missing, a sold token still showed), so it only adds names, logos and prices
// here, plus the 24 hour change when it has it.

export const WSOL_MINT = 'So11111111111111111111111111111111111111112'
const NATIVE_SOL = '11111111111111111111111111111111'
const TOKEN_PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']
const MAX_PRICED_TOKENS = 90
const INFO_TTL_MS = 5 * 60_000

export type TokenInfo = {
  mint: string
  symbol: string
  name: string
  image: string | null
  priceUsd: number | null
  reserveUsd: number | null
  cgId: string | null
}

export type Holding = {
  mint: string
  isNative: boolean
  symbol: string
  name: string
  image: string | null
  amount: number
  priceUsd: number | null
  valueUsd: number | null
  change24h: number | null
  reserveUsd: number | null
  cgId: string | null
}

export type WalletHoldings = { total: number; holdings: Holding[] }

// After a swap or transfer confirms, every wallet view reads Solana again instead of showing what it had cached.
export function refreshWalletViews(client: { invalidateQueries: (filters: { queryKey: unknown[] }) => Promise<void> }) {
  for (const key of ['wallet-holdings', 'wallet-activity', 'xray', 'trade-balance', 'send-balance']) {
    void client.invalidateQueries({ queryKey: [key] })
  }
}

// ---------- Token names, logos and prices (cached briefly, shared by holdings and history) ----------

const infoCache = new Map<string, { at: number; info: TokenInfo | null }>()

export async function tokenInfo(mints: string[]): Promise<Map<string, TokenInfo>> {
  const out = new Map<string, TokenInfo>()
  const missing: string[] = []
  for (const mint of new Set(mints)) {
    const hit = infoCache.get(mint)
    if (hit && Date.now() - hit.at < INFO_TTL_MS) {
      if (hit.info) out.set(mint, hit.info)
    } else missing.push(mint)
  }
  for (let i = 0; i < missing.length; i += 30) {
    const chunk = missing.slice(i, i + 30)
    const doc = await apiGet<CgList<CgTokenAttributes>>(`/v1/cg/onchain/networks/solana/tokens/multi/${chunk.join(',')}`).catch(
      () => null,
    )
    const found = new Map((doc?.data ?? []).map((t) => [t.attributes.address, t.attributes]))
    for (const mint of chunk) {
      const a = found.get(mint)
      const info: TokenInfo | null = a
        ? {
            cgId: a.coingecko_coin_id,
            image: a.image_url,
            mint,
            name: a.name,
            priceUsd: toNumber(a.price_usd),
            reserveUsd: toNumber(a.total_reserve_in_usd),
            symbol: a.symbol,
          }
        : null
      // A failed lookup is not cached, so the next refresh asks again.
      if (doc) infoCache.set(mint, { at: Date.now(), info })
      if (info) out.set(mint, info)
    }
  }
  return out
}

// ---------- Holdings ----------

type ParsedTokenAccount = {
  account: { data: { parsed: { info: { mint: string; tokenAmount: { amount: string; decimals: number } } } } }
}

type CgBalance = { address: string; h24_price_change_percentage: string | null }

export async function fetchWalletHoldings(address: string): Promise<WalletHoldings> {
  const [lamports, ...programAccounts] = await Promise.all([
    solanaRpc<{ value: number }>('getBalance', [address, { commitment: 'confirmed' }]).then((r) => r.value),
    ...TOKEN_PROGRAMS.map((programId) =>
      solanaRpc<{ value: ParsedTokenAccount[] }>('getTokenAccountsByOwner', [
        address,
        { programId },
        { commitment: 'confirmed', encoding: 'jsonParsed' },
      ]).then((r) => r.value),
    ),
  ])
  // Several accounts can hold the same token; add them up. Wrapped SOL counts as SOL.
  const amounts = new Map<string, number>()
  let sol = lamports / 1e9
  for (const account of programAccounts.flat()) {
    const { mint, tokenAmount } = account.account.data.parsed.info
    const amount = Number(tokenAmount.amount) / 10 ** tokenAmount.decimals
    if (!(amount > 0)) continue
    if (mint === WSOL_MINT) sol += amount
    else amounts.set(mint, (amounts.get(mint) ?? 0) + amount)
  }

  // The 24 hour change comes from CoinGecko's wallet index when it has the token; it is a nice extra, never required.
  const changes = new Map<string, number | null>()
  const index = await apiGet<{ data?: { attributes?: { balances?: CgBalance[] } } }>(
    `/v1/cg/onchain/wallets/${address}/balances`,
    { networks: 'solana', per_page: 50, sort: 'value_usd_desc' },
  ).catch(() => null)
  const indexed = index?.data?.attributes?.balances ?? []
  for (const b of indexed) changes.set(b.address === NATIVE_SOL ? WSOL_MINT : b.address, toNumber(b.h24_price_change_percentage))

  // Price the tokens CoinGecko already ranks by value first, then the rest, up to a sane number for big wallets.
  const ranked = indexed.map((b) => b.address).filter((m) => amounts.has(m))
  const order = [...new Set([...ranked, ...amounts.keys()])].slice(0, MAX_PRICED_TOKENS)
  const infos = await tokenInfo([WSOL_MINT, ...order])

  const holdings: Holding[] = []
  if (sol > 0) {
    const info = infos.get(WSOL_MINT)
    holdings.push({
      amount: sol,
      cgId: 'solana',
      change24h: changes.get(WSOL_MINT) ?? null,
      image: info?.image ?? null,
      isNative: true,
      mint: WSOL_MINT,
      name: 'Solana',
      priceUsd: info?.priceUsd ?? null,
      reserveUsd: null,
      symbol: 'SOL',
      valueUsd: info?.priceUsd !== null && info?.priceUsd !== undefined ? sol * info.priceUsd : null,
    })
  }
  for (const [mint, amount] of amounts) {
    const info = infos.get(mint)
    const price = info?.priceUsd ?? null
    holdings.push({
      amount,
      cgId: info?.cgId ?? null,
      change24h: changes.get(mint) ?? null,
      image: info?.image ?? null,
      isNative: false,
      mint,
      name: info?.name ?? 'Unknown token',
      priceUsd: price,
      reserveUsd: info?.reserveUsd ?? null,
      symbol: info?.symbol ?? `${mint.slice(0, 4)}...`,
      valueUsd: price !== null ? amount * price : null,
    })
  }
  // Priced tokens by value first; tokens nobody prices (often spam airdrops) at the end, named ones before unknown.
  holdings.sort((a, b) => {
    if (a.valueUsd !== null && b.valueUsd !== null) return b.valueUsd - a.valueUsd
    if (a.valueUsd !== null) return -1
    if (b.valueUsd !== null) return 1
    return Number(b.name !== 'Unknown token') - Number(a.name !== 'Unknown token')
  })
  const total = holdings.reduce((sum, h) => sum + (h.valueUsd ?? 0), 0)
  return { holdings, total }
}

// ---------- Activity: what each recent transaction did to this wallet ----------

export type ActivityKind = 'buy' | 'sell' | 'swap' | 'send' | 'receive' | 'other' | 'failed'

export type ActivityToken = { mint: string; symbol: string; name: string; image: string | null; amount: number }

export type Activity = {
  signature: string
  time: number | null
  kind: ActivityKind
  // The token the line is about (bought, sold, received...). For a swap between two tokens, `token` came in and
  // `other` went out. `sol` is the SOL that moved alongside, without the network fee.
  token: ActivityToken | null
  other: ActivityToken | null
  sol: number
  fee: number
  valueUsd: number | null
}

type TokenBalanceEntry = { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { amount: string; decimals: number } }
type ParsedTx = {
  blockTime: number | null
  meta: {
    err: unknown
    fee: number
    preBalances: number[]
    postBalances: number[]
    preTokenBalances?: TokenBalanceEntry[]
    postTokenBalances?: TokenBalanceEntry[]
  } | null
  transaction: { message: { accountKeys: ({ pubkey: string; signer: boolean } | string)[] } }
}

async function inBatches<T, R>(items: T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(run))))
  return out
}

function tokenDeltas(tx: ParsedTx, owner: string): Map<string, number> {
  const sum = (list: TokenBalanceEntry[] | undefined) => {
    const m = new Map<string, number>()
    for (const b of list ?? []) {
      if (b.owner !== owner) continue
      const v = Number(b.uiTokenAmount.amount) / 10 ** b.uiTokenAmount.decimals
      m.set(b.mint, (m.get(b.mint) ?? 0) + v)
    }
    return m
  }
  const pre = sum(tx.meta?.preTokenBalances)
  const post = sum(tx.meta?.postTokenBalances)
  const out = new Map<string, number>()
  for (const mint of new Set([...pre.keys(), ...post.keys()])) {
    const d = (post.get(mint) ?? 0) - (pre.get(mint) ?? 0)
    if (Math.abs(d) > 0) out.set(mint, d)
  }
  return out
}

// SOL locked into token accounts this owner opened in the transaction, minus SOL released from ones it closed.
function rentMoved(tx: ParsedTx, owner: string): number {
  const meta = tx.meta
  if (!meta) return 0
  const pre = new Set((meta.preTokenBalances ?? []).filter((b) => b.owner === owner).map((b) => b.accountIndex))
  const post = new Set((meta.postTokenBalances ?? []).filter((b) => b.owner === owner).map((b) => b.accountIndex))
  let lamports = 0
  for (const i of post) if (!pre.has(i)) lamports += meta.postBalances[i] - meta.preBalances[i]
  for (const i of pre) if (!post.has(i)) lamports -= meta.preBalances[i] - meta.postBalances[i]
  return lamports / 1e9
}

// A confirmed transaction never changes, so each one is read once per app session; refreshes only fetch new ones.
const txCache = new Map<string, ParsedTx>()

export async function fetchWalletActivity(address: string, limit = 15): Promise<Activity[]> {
  const signatures = await solanaRpc<{ signature: string; blockTime: number | null; err: unknown }[]>(
    'getSignaturesForAddress',
    [address, { commitment: 'confirmed', limit }],
  )
  const load = async (signature: string) => {
    const known = txCache.get(signature)
    if (known) return known
    const tx = await solanaRpc<ParsedTx | null>('getTransaction', [
      signature,
      { commitment: 'confirmed', encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 },
    ]).catch(() => null)
    if (tx) txCache.set(signature, tx)
    return tx
  }
  // Public RPC hosts limit bursts, so a few at a time, and one more try for any that did not come back.
  const txs = await inBatches(signatures, 4, (s) => load(s.signature))
  const again = signatures.map((s, i) => (txs[i] ? null : i)).filter((i): i is number => i !== null)
  if (again.length) {
    await new Promise((resolve) => setTimeout(resolve, 800))
    const retried = await inBatches(again, 2, (i) => load(signatures[i].signature))
    again.forEach((i, n) => (txs[i] = retried[n]))
  }

  type Raw = { signature: string; time: number | null; failed: boolean; fee: number; sol: number; tokens: Map<string, number> }
  const raws: Raw[] = signatures.map((s, i) => {
    const tx = txs[i]
    const keys = tx?.transaction.message.accountKeys.map((k) => (typeof k === 'string' ? k : k.pubkey)) ?? []
    const at = keys.indexOf(address)
    const payer = keys[0] === address
    const fee = payer ? (tx?.meta?.fee ?? 0) / 1e9 : 0
    const lamports = at >= 0 && tx?.meta ? (tx.meta.postBalances[at] - tx.meta.preBalances[at]) / 1e9 : 0
    const tokens = tx ? tokenDeltas(tx, address) : new Map<string, number>()
    // Wrapped SOL is SOL for the person; the fee is shown apart, so it is taken out of the SOL that moved.
    const wsol = tokens.get(WSOL_MINT) ?? 0
    tokens.delete(WSOL_MINT)
    // Rent parked in a token account the transaction opened (about 0.002 SOL), or released from one it closed, is
    // still the owner's money and not part of the trade price.
    const rent = tx ? rentMoved(tx, address) : 0
    return {
      failed: Boolean(s.err ?? tx?.meta?.err),
      fee,
      signature: s.signature,
      sol: lamports + fee + wsol + rent,
      time: s.blockTime ?? tx?.blockTime ?? null,
      tokens,
    }
  })

  const infos = await tokenInfo([WSOL_MINT, ...raws.flatMap((r) => [...r.tokens.keys()])])
  const solPrice = infos.get(WSOL_MINT)?.priceUsd ?? null
  const asToken = (mint: string, amount: number): ActivityToken => {
    const info = infos.get(mint)
    return { amount: Math.abs(amount), image: info?.image ?? null, mint, name: info?.name ?? 'Unknown token', symbol: info?.symbol ?? `${mint.slice(0, 4)}...` }
  }
  // Rent for a token account (about 0.002 SOL) moves with buys and sells; below that the SOL side is not the trade.
  const DUST_SOL = 0.000_01

  return raws.map((r): Activity => {
    const ins = [...r.tokens].filter(([, d]) => d > 0)
    const outs = [...r.tokens].filter(([, d]) => d < 0)
    const solAbs = Math.abs(r.sol)
    const valueOf = (t: ActivityToken | null) => {
      const p = t ? infos.get(t.mint)?.priceUsd : null
      return t && p !== null && p !== undefined ? t.amount * p : null
    }
    const solValue = solPrice !== null && solAbs > DUST_SOL ? solAbs * solPrice : null
    const base = { fee: r.fee, signature: r.signature, sol: solAbs > DUST_SOL ? solAbs : 0, time: r.time }
    if (r.failed) return { ...base, kind: 'failed', other: null, token: null, valueUsd: null }
    if (ins.length && outs.length) {
      const token = asToken(ins[0][0], ins[0][1])
      return { ...base, kind: 'swap', other: asToken(outs[0][0], outs[0][1]), token, valueUsd: valueOf(token) }
    }
    if (ins.length && r.sol < -DUST_SOL) {
      const token = asToken(ins[0][0], ins[0][1])
      return { ...base, kind: 'buy', other: null, token, valueUsd: solValue ?? valueOf(token) }
    }
    if (outs.length && r.sol > DUST_SOL) {
      const token = asToken(outs[0][0], outs[0][1])
      return { ...base, kind: 'sell', other: null, token, valueUsd: solValue ?? valueOf(token) }
    }
    if (ins.length) {
      const token = asToken(ins[0][0], ins[0][1])
      return { ...base, kind: 'receive', other: null, token, valueUsd: valueOf(token) }
    }
    if (outs.length) {
      const token = asToken(outs[0][0], outs[0][1])
      return { ...base, kind: 'send', other: null, token, valueUsd: valueOf(token) }
    }
    if (r.sol > DUST_SOL) return { ...base, kind: 'receive', other: null, token: null, valueUsd: solValue }
    if (r.sol < -DUST_SOL) return { ...base, kind: 'send', other: null, token: null, valueUsd: solValue }
    return { ...base, kind: 'other', other: null, token: null, valueUsd: null }
  })
}
