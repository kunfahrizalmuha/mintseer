import { apiGet } from '@/features/api/api-client'
import { solanaRpc } from '@/features/api/solana-rpc'
import { startProgress } from '@/features/shell/data-access/load-progress'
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
  for (const key of ['wallet-holdings', 'wallet-activity', 'wallet-pnl', 'trade-balance', 'send-balance']) {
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
  // Up to 30 tokens per request, all requests at once.
  const chunks: string[][] = []
  for (let i = 0; i < missing.length; i += 30) chunks.push(missing.slice(i, i + 30))
  await Promise.all(
    chunks.map(async (chunk) => {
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
    }),
  )
  return out
}

// ---------- Holdings ----------

type ParsedTokenAccount = {
  account: { data: { parsed: { info: { mint: string; tokenAmount: { amount: string; decimals: number } } } } }
}

type CgBalance = { address: string; h24_price_change_percentage: string | null }

export const holdingsProgressKey = (address: string) => `holdings:${address}`

export async function fetchWalletHoldings(address: string): Promise<WalletHoldings> {
  const progress = startProgress(holdingsProgressKey(address))
  // The 24 hour change comes from CoinGecko's wallet index when it has the token; it is a nice extra, never
  // required. Asked at the same time as Solana, so it never adds a wait of its own.
  const indexRequest = apiGet<{ data?: { attributes?: { balances?: CgBalance[] } } }>(
    `/v1/cg/onchain/wallets/${address}/balances`,
    { networks: 'solana', per_page: 50, sort: 'value_usd_desc' },
  ).catch(() => null)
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
  progress.done('chain')

  // Names, logos and prices. Most wallets hold few enough tokens to price them all right away, alongside the wallet
  // index; a very big wallet waits for the index so the tokens worth the most are the ones priced.
  const changes = new Map<string, number | null>()
  let infos: Map<string, TokenInfo>
  let indexed: CgBalance[]
  if (amounts.size <= MAX_PRICED_TOKENS) {
    const [info, index] = await Promise.all([tokenInfo([WSOL_MINT, ...amounts.keys()]), indexRequest])
    infos = info
    indexed = index?.data?.attributes?.balances ?? []
  } else {
    indexed = (await indexRequest)?.data?.attributes?.balances ?? []
    const ranked = indexed.map((b) => b.address).filter((m) => amounts.has(m))
    infos = await tokenInfo([WSOL_MINT, ...[...new Set([...ranked, ...amounts.keys()])].slice(0, MAX_PRICED_TOKENS)])
  }
  for (const b of indexed) changes.set(b.address === NATIVE_SOL ? WSOL_MINT : b.address, toNumber(b.h24_price_change_percentage))
  progress.done('prices')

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

// 'unread': Solana did not send the details in time; the next refresh asks again.
export type ActivityKind = 'buy' | 'sell' | 'swap' | 'send' | 'receive' | 'other' | 'failed' | 'unread'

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
  // Where a trade ran, such as Jupiter or Meteora DLMM, when the transaction used a known exchange.
  venue: string | null
  // A trade this wallet signed that left its balances where they were (arbitrage, or a bot trading for another
  // wallet), so nothing was bought or sold.
  roundTrip: boolean
  // SOL of rent that came back from token accounts this transaction closed.
  rentBack: number
  // This wallet paid into an exchange trade whose result went to another wallet (swap and send).
  paidForOther: boolean
  // Someone else sent this wallet a transfer worth nothing: the usual trick to plant a lookalike address in its history.
  zeroTransfer: boolean
  // Someone else put a compressed NFT in this wallet without asking (mostly spam with a phishing link).
  nftDrop: boolean
}

type TokenBalanceEntry = { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { amount: string; decimals: number } }
type ParsedInstruction = { programId?: string }
export type ParsedTx = {
  blockTime: number | null
  meta: {
    err: unknown
    fee: number
    preBalances: number[]
    postBalances: number[]
    preTokenBalances?: TokenBalanceEntry[]
    postTokenBalances?: TokenBalanceEntry[]
    innerInstructions?: { instructions: ParsedInstruction[] }[] | null
  } | null
  transaction: {
    message: { accountKeys: ({ pubkey: string; signer: boolean } | string)[]; instructions?: ParsedInstruction[] }
  }
}

// Exchanges and routers by program. Routers come first: a Jupiter trade that ran through Meteora is "on Jupiter",
// the app the person used. Unknown programs leave the venue empty; the trade itself is still read from the balances.
const VENUES: [string, string][] = [
  ['JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', 'Jupiter'],
  ['JUP4Fb2cqiRUcaTHdrPC8h2gNsA2ETXiPDD33WcGuJB', 'Jupiter'],
  ['jupoNjAxXgZ4rjzxzPMP4oxduvQsQtZzyknqvzYNrNu', 'Jupiter limit order'],
  ['DCA265Vj8a9CEuX1eb1LWRnDT7uK6q1xMipnNyWb7v4', 'Jupiter DCA'],
  ['DF1ow4tspfHX9JwWJsAb9epbkA8hmpSEAtxXy1V27QBH', 'DFlow'],
  ['6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P', 'Pump.fun'],
  ['pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA', 'PumpSwap'],
  ['LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo', 'Meteora DLMM'],
  ['cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG', 'Meteora DAMM v2'],
  ['Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB', 'Meteora'],
  ['dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN', 'Meteora DBC'],
  ['675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8', 'Raydium'],
  ['CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C', 'Raydium CPMM'],
  ['CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK', 'Raydium CLMM'],
  ['LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj', 'Raydium LaunchLab'],
  ['whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc', 'Orca'],
  ['PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY', 'Phoenix'],
  ['opnb2LAfJYbRMAHHvqjCwQxanZn7ReEHp1k81EohpZb', 'OpenBook'],
  ['MoonCVVNZFSYkqNXP6bxHLPL6QQJiMagDL3qcqUQTrG', 'Moonshot'],
]

function programsOf(tx: ParsedTx): Set<string> {
  const programs = new Set<string>()
  for (const ix of tx.transaction.message.instructions ?? []) if (ix.programId) programs.add(ix.programId)
  for (const inner of tx.meta?.innerInstructions ?? []) {
    for (const ix of inner.instructions) if (ix.programId) programs.add(ix.programId)
  }
  return programs
}

export function venueOf(tx: ParsedTx): string | null {
  const programs = programsOf(tx)
  return VENUES.find(([program]) => programs.has(program))?.[1] ?? null
}

// Runs `run` on every item with at most `size` running at once; a new one starts the moment one finishes.
async function inPool<T, R>(items: T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const index = next++
      out[index] = await run(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker))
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

export const activityProgressKey = (address: string) => `activity:${address}`

export async function fetchWalletActivity(address: string, limit = 15): Promise<Activity[]> {
  const progress = startProgress(activityProgressKey(address))
  const signatures = await solanaRpc<{ signature: string; blockTime: number | null; err: unknown }[]>(
    'getSignaturesForAddress',
    [address, { commitment: 'confirmed', limit }],
  )
  progress.done('list')
  let read = signatures.filter((s) => txCache.has(s.signature)).length
  progress.count(read, signatures.length)

  const load = async (signature: string) => {
    const known = txCache.get(signature)
    if (known) return known
    const tx = await solanaRpc<ParsedTx | null>('getTransaction', [
      signature,
      // Version 1 is Solana's newer transaction format; asking for 0 only made the network refuse those.
      { commitment: 'confirmed', encoding: 'jsonParsed', maxSupportedTransactionVersion: 1 },
    ]).catch(() => null)
    if (tx) txCache.set(signature, tx)
    return tx
  }
  // Eight at a time (the RPC layer sends history reads to the host that allows many), and one more try for any
  // that did not come back. The count on screen moves with every transaction read.
  const cachedBefore = new Set(signatures.filter((s) => txCache.has(s.signature)).map((s) => s.signature))
  const txs = await inPool(signatures, 8, async (s) => {
    const tx = await load(s.signature)
    if (!cachedBefore.has(s.signature)) progress.count(++read, signatures.length)
    return tx
  })
  const again = signatures.map((s, i) => (txs[i] ? null : i)).filter((i): i is number => i !== null)
  if (again.length) {
    await new Promise((resolve) => setTimeout(resolve, 600))
    const retried = await inPool(again, 4, (i) => load(signatures[i].signature))
    again.forEach((i, n) => (txs[i] = retried[n]))
  }
  progress.count(signatures.length, signatures.length)
  progress.done('read')

  const raws = signatures.map((s, i) => ({
    ...readTransaction(txs[i] ?? null, address, s.err),
    signature: s.signature,
    time: s.blockTime ?? txs[i]?.blockTime ?? null,
  }))

  const infos = await tokenInfo([WSOL_MINT, ...raws.flatMap((r) => [...r.tokens.keys()])])
  progress.done('names')
  return raws.map((r) => ({ ...describeActivity(r, infos), signature: r.signature, time: r.time }))
}

// What one transaction did to `owner`'s balances, whatever exchange or router it went through: SOL in or out (wrapped
// SOL counts as SOL; the network fee and token account rent are left out), and each token's change.
export type RawActivity = {
  failed: boolean
  read: boolean
  fee: number
  sol: number
  tokens: Map<string, number>
  venue: string | null
  // This wallet signed the transaction (it acted), rather than only being paid or touched by it.
  signer: boolean
  // Tokens moved for other owners (pools, other wallets) in the same transaction.
  othersMoved: boolean
  // Rent locked (positive) or released (negative) by token accounts this wallet opened or closed.
  rent: number
  // Only plain transfers (System program, with compute budget or memo), no other program.
  plainTransfer: boolean
  // Minted or moved a compressed NFT (Metaplex Bubblegum).
  compressedNft: boolean
}

export function readTransaction(tx: ParsedTx | null, owner: string, signatureErr?: unknown): RawActivity {
  const keys = tx?.transaction.message.accountKeys.map((k) => (typeof k === 'string' ? k : k.pubkey)) ?? []
  const at = keys.indexOf(owner)
  const fee = keys[0] === owner ? (tx?.meta?.fee ?? 0) / 1e9 : 0
  const lamports = at >= 0 && tx?.meta ? (tx.meta.postBalances[at] - tx.meta.preBalances[at]) / 1e9 : 0
  const tokens = tx ? tokenDeltas(tx, owner) : new Map<string, number>()
  // Wrapped SOL is SOL for the person; the fee is shown apart, so it is taken out of the SOL that moved.
  const wsol = tokens.get(WSOL_MINT) ?? 0
  tokens.delete(WSOL_MINT)
  // Rent parked in a token account the transaction opened (about 0.002 SOL), or released from one it closed, is
  // still the owner's money and not part of the trade price.
  const rent = tx ? rentMoved(tx, owner) : 0
  const entry = tx?.transaction.message.accountKeys[at]
  const othersMoved = Boolean(
    tx?.meta &&
      [...(tx.meta.preTokenBalances ?? []), ...(tx.meta.postTokenBalances ?? [])].some((b) => b.owner && b.owner !== owner) &&
      tokenDeltasExcept(tx, owner),
  )
  return {
    failed: Boolean(signatureErr ?? tx?.meta?.err),
    fee,
    othersMoved,
    read: Boolean(tx),
    rent,
    signer: typeof entry === 'object' && entry !== null ? entry.signer : at === 0,
    sol: lamports + fee + wsol + rent,
    tokens,
    compressedNft: tx ? programsOf(tx).has(BUBBLEGUM) : false,
    plainTransfer: tx ? [...programsOf(tx)].every((p) => PLAIN_PROGRAMS.has(p)) : false,
    venue: tx ? venueOf(tx) : null,
  }
}

const BUBBLEGUM = 'BGUMAp9Gq7iTEuizy4pqaxsTyUCBK68MDfK752saRPUY'
const PLAIN_PROGRAMS = new Set([
  '11111111111111111111111111111111',
  'ComputeBudget111111111111111111111111111111',
  'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
])

// Whether any token balance not owned by `owner` changed.
function tokenDeltasExcept(tx: ParsedTx, owner: string): boolean {
  const key = (b: TokenBalanceEntry) => `${b.accountIndex}`
  const pre = new Map((tx.meta?.preTokenBalances ?? []).filter((b) => b.owner !== owner).map((b) => [key(b), b.uiTokenAmount.amount]))
  for (const b of tx.meta?.postTokenBalances ?? []) {
    if (b.owner === owner) continue
    if (pre.get(key(b)) !== b.uiTokenAmount.amount) return true
    pre.delete(key(b))
  }
  // Accounts that were closed in the transaction.
  return [...pre.values()].some((amount) => amount !== '0')
}

// Rent for a token account (about 0.002 SOL) moves with buys and sells; below this the SOL side is not the trade.
const DUST_SOL = 0.000_01
// A transaction through an exchange that moved no tokens for this wallet and less SOL than this was run for someone
// else (a trading bot's relayer) or was arbitrage: the wallet's own money barely moved.
const TRADE_DUST_SOL = 0.001

// Puts a transaction in plain words. Each side of a trade is the leg worth the most: a multi-hop route can leave
// dust of a middle token, and a sale can come with a small reward token, and neither is what was traded.
export function describeActivity(r: RawActivity, infos: Map<string, TokenInfo>): Omit<Activity, 'signature' | 'time'> {
  const solPrice = infos.get(WSOL_MINT)?.priceUsd ?? null
  const asToken = (mint: string, amount: number): ActivityToken => {
    const info = infos.get(mint)
    return {
      amount: Math.abs(amount),
      image: info?.image ?? null,
      mint,
      name: info?.name ?? 'Unknown token',
      symbol: info?.symbol ?? `${mint.slice(0, 4)}...`,
    }
  }
  const usd = (mint: string, amount: number) => {
    const price = mint === WSOL_MINT ? solPrice : infos.get(mint)?.priceUsd
    return price !== null && price !== undefined ? Math.abs(amount) * price : null
  }
  // Each leg: a token, or SOL (as WSOL_MINT) when more than dust moved. Ranked by value; legs nobody prices go last,
  // and between two unpriced legs SOL wins, since it is what most trades are against.
  type Leg = { mint: string; amount: number; value: number | null }
  const rank = (legs: Leg[]) =>
    legs.sort((a, b) => {
      if (a.value !== null && b.value !== null) return b.value - a.value
      if (a.value !== null) return -1
      if (b.value !== null) return 1
      return Number(b.mint === WSOL_MINT) - Number(a.mint === WSOL_MINT)
    })
  const solLeg: Leg | null = Math.abs(r.sol) > DUST_SOL ? { amount: r.sol, mint: WSOL_MINT, value: usd(WSOL_MINT, r.sol) } : null
  const tokenLegs = [...r.tokens].map(([mint, amount]): Leg => ({ amount, mint, value: usd(mint, amount) }))
  const ins = rank([...tokenLegs.filter((l) => l.amount > 0), ...(solLeg && solLeg.amount > 0 ? [solLeg] : [])])
  const outs = rank([...tokenLegs.filter((l) => l.amount < 0), ...(solLeg && solLeg.amount < 0 ? [solLeg] : [])])
  const into = ins[0]
  const outOf = outs[0]
  const solAbs = Math.abs(r.sol)
  const base = {
    fee: r.fee,
    other: null,
    paidForOther: false,
    zeroTransfer: false,
    nftDrop: false,
    rentBack: r.rent < -DUST_SOL ? -r.rent : 0,
    roundTrip: false,
    sol: solAbs > DUST_SOL ? solAbs : 0,
    token: null,
    valueUsd: null,
    venue: r.venue,
  }

  if (r.failed) return { ...base, kind: 'failed' }
  if (!r.read) return { ...base, kind: 'unread' }
  // Signed an exchange transaction that moved other owners' tokens but not this wallet's money.
  if (r.venue && r.signer && r.othersMoved && tokenLegs.length === 0 && solAbs < TRADE_DUST_SOL) {
    return { ...base, kind: 'other', roundTrip: true }
  }
  if (into && outOf) {
    if (outOf.mint === WSOL_MINT) {
      return { ...base, kind: 'buy', token: asToken(into.mint, into.amount), valueUsd: outOf.value ?? into.value }
    }
    if (into.mint === WSOL_MINT) {
      return { ...base, kind: 'sell', token: asToken(outOf.mint, outOf.amount), valueUsd: into.value ?? outOf.value }
    }
    const token = asToken(into.mint, into.amount)
    return { ...base, kind: 'swap', other: asToken(outOf.mint, outOf.amount), token, valueUsd: into.value ?? outOf.value }
  }
  if (into) {
    return into.mint === WSOL_MINT
      ? { ...base, kind: 'receive', valueUsd: into.value }
      : { ...base, kind: 'receive', token: asToken(into.mint, into.amount), valueUsd: into.value }
  }
  if (outOf) {
    const paidForOther = Boolean(r.venue && r.signer && r.othersMoved)
    return outOf.mint === WSOL_MINT
      ? { ...base, kind: 'send', paidForOther, valueUsd: outOf.value }
      : { ...base, kind: 'send', paidForOther, token: asToken(outOf.mint, outOf.amount), valueUsd: outOf.value }
  }
  const untouched = !r.signer && tokenLegs.length === 0 && solAbs < DUST_SOL
  return { ...base, kind: 'other', nftDrop: untouched && r.compressedNft, zeroTransfer: untouched && r.plainTransfer }
}
