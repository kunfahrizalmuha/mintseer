import {
  AccountRole,
  address as toAddress,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getAddressEncoder,
  getProgramDerivedAddress,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Instruction,
  type Transaction,
} from '@solana/kit'
import { getAddMemoInstruction } from '@solana-program/memo'
import { useQuery } from '@tanstack/react-query'

import { apiGet } from '@/features/api/api-client'
import { solanaRpc } from '@/features/api/solana-rpc'
import { isSolanaAddress } from '@/features/scan/util/parse-scan-input'
import { getLatestBlockhash, MAINNET_RPC } from '@/features/trade/data-access/swap'

// Tap to pay: a shop (or a friend) asks for an amount in its own currency, Mintseer turns it into USDC, and the
// customer pays with whatever token they hold. Payments settle in USDC on Solana mainnet. Requests use the open
// Solana Pay link format, so any Solana Pay wallet can pay a Mintseer request with USDC too.

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const USDC_DECIMALS = 6
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const ATA_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
const SYSTEM_PROGRAM = '11111111111111111111111111111111'
// The largest single payment Mintseer builds. A typo with three extra zeros should not reach the wallet.
export const MAX_PAYMENT_USDC = 10_000

export type PayRequest = {
  link: string
  recipient: string
  // USDC as a decimal string with at most 6 decimals, or null when the payer types the amount (a counter sticker).
  amount: string | null
  label: string | null
  message: string | null
  memo: string | null
  references: string[]
}

export type ParsedPayLink =
  | { ok: true; request: PayRequest }
  | {
      ok: false
      reason: 'not-pay-link' | 'transaction-request' | 'sol' | 'other-token' | 'bad-amount' | 'bad-recipient'
    }

// Solana Pay transfer request: solana:<recipient>?amount=&spl-token=&reference=&label=&message=&memo=
// Values are percent-encoded; '+' is read as a space as well, as some wallets write it that way.
function readQuery(query: string): [string, string][] {
  const out: [string, string][] = []
  for (const part of query.split('&')) {
    if (!part) continue
    const eq = part.indexOf('=')
    const key = eq < 0 ? part : part.slice(0, eq)
    const raw = eq < 0 ? '' : part.slice(eq + 1)
    try {
      out.push([decodeURIComponent(key), decodeURIComponent(raw.replace(/\+/g, ' '))])
    } catch {
      out.push([key, raw])
    }
  }
  return out
}

export function parsePayLink(raw: string): ParsedPayLink {
  const text = raw.trim()
  if (!/^solana:/i.test(text)) return { ok: false, reason: 'not-pay-link' }
  const body = text.slice('solana:'.length)
  // solana:https://... is a transaction request: a shop's server builds the transaction. Mintseer does not run those.
  if (/^https?(:|%3A)/i.test(body)) return { ok: false, reason: 'transaction-request' }
  const [recipientPart, query = ''] = body.split('?')
  const recipient = decodeURIComponent(recipientPart ?? '')
  if (!isSolanaAddress(recipient)) return { ok: false, reason: 'bad-recipient' }
  const params = readQuery(query)
  const one = (name: string) => params.find(([k]) => k === name)?.[1]?.trim() || null
  const splToken = one('spl-token')
  const amount = one('amount')
  if (splToken && splToken !== USDC_MINT) return { ok: false, reason: 'other-token' }
  // A request for an amount of SOL (no spl-token, an amount): Mintseer settles in USDC, so the wallet app pays it.
  if (!splToken && amount) return { ok: false, reason: 'sol' }
  if (amount !== null) {
    if (!/^\d+(\.\d{1,6})?$/.test(amount) || Number(amount) <= 0 || Number(amount) > MAX_PAYMENT_USDC) {
      return { ok: false, reason: 'bad-amount' }
    }
  }
  const references = params.filter(([k, v]) => k === 'reference' && isSolanaAddress(v)).map(([, v]) => v)
  return {
    ok: true,
    request: {
      amount,
      label: one('label'),
      link: text,
      memo: one('memo'),
      message: one('message'),
      recipient,
      references,
    },
  }
}

// Where a scanned or pasted text should go: the Pay screen, or nowhere (then it is treated as a token as before).
// A solana: link for another token keeps opening that token's check, as it always did.
export function isPaymentLink(raw: string): boolean {
  const parsed = parsePayLink(raw)
  return (
    parsed.ok ||
    (!parsed.ok &&
      (parsed.reason === 'sol' || parsed.reason === 'transaction-request' || parsed.reason === 'bad-amount'))
  )
}

export function buildPayLink(input: {
  recipient: string
  amount?: string | null
  label?: string | null
  message?: string | null
}) {
  const parts: string[] = []
  if (input.amount) parts.push(`amount=${input.amount}`)
  parts.push(`spl-token=${USDC_MINT}`)
  if (input.label) parts.push(`label=${encodeURIComponent(input.label)}`)
  if (input.message) parts.push(`message=${encodeURIComponent(input.message)}`)
  return `solana:${input.recipient}?${parts.join('&')}`
}

// ---------- Amounts ----------

// USDC base units (6 decimals) from a decimal string, without floating point.
export function usdcUnits(amount: string): bigint {
  const [whole = '0', frac = ''] = amount.split('.')
  return BigInt(whole) * 1_000_000n + BigInt((frac + '000000').slice(0, 6))
}

export function usdcText(units: bigint): string {
  const whole = units / 1_000_000n
  const frac = (units % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '')
  return frac ? `${whole}.${frac}` : whole.toString()
}

// A price in the shop's currency, turned into USDC and rounded up to the next USDC base unit, so the shop never
// receives less than it asked for.
export function fiatToUsdc(fiat: number, fiatPerUsdc: number): bigint | null {
  if (!(fiat > 0) || !(fiatPerUsdc > 0)) return null
  const units = BigInt(Math.ceil((fiat / fiatPerUsdc) * 1_000_000 - 1e-6))
  return units > 0n ? units : null
}

// What one USDC is worth in a currency, from CoinGecko's simple price (refreshed every minute).
export function useUsdcPrice(currency: string) {
  const code = currency.toLowerCase()
  return useQuery({
    queryFn: async () => {
      const doc = await apiGet<Record<string, Record<string, number>>>('/v1/cg/simple/price', {
        ids: 'usd-coin',
        precision: 'full',
        vs_currencies: code,
      })
      const value = doc?.['usd-coin']?.[code]
      if (!value || !(value > 0)) throw new Error(`CoinGecko has no USDC price in ${code.toUpperCase()} right now.`)
      return value
    },
    queryKey: ['usdc-fiat', code],
    refetchInterval: 60_000,
    staleTime: 30_000,
  })
}

// Money in a currency the way the phone writes it: Rp 150.000 on an Indonesian phone, $9.32 on an American one.
export function formatMoney(value: number, currency: string): string {
  const code = currency.toUpperCase()
  // A price shows cents only when it has them, and then always two: $5, $4.50, never $4.5.
  const digits = Math.abs(value) >= 1000 || Number.isInteger(value) ? 0 : 2
  try {
    return new Intl.NumberFormat(undefined, {
      currency: code,
      maximumFractionDigits: digits,
      minimumFractionDigits: digits,
      style: 'currency',
    }).format(value)
  } catch {
    return `${code} ${value.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`
  }
}

// An exchange rate needs more digits than a price: 1 USDC = $0.9997, not $1.
export function formatRate(value: number, currency: string): string {
  const digits = value >= 1000 ? 0 : value >= 10 ? 2 : 4
  try {
    return new Intl.NumberFormat(undefined, {
      currency: currency.toUpperCase(),
      maximumFractionDigits: digits,
      minimumFractionDigits: Math.min(digits, 2),
      style: 'currency',
    }).format(value)
  } catch {
    return `${currency.toUpperCase()} ${value.toLocaleString('en-US', { maximumFractionDigits: digits })}`
  }
}

// Reads what a person typed as a price: digits with one decimal point or comma, at most two decimals.
export function parseFiatInput(text: string): number | null {
  const clean = text.replace(/\s/g, '')
  if (!/^\d+([.,]\d{0,2})?$/.test(clean)) return null
  const value = Number(clean.replace(',', '.'))
  return value > 0 ? value : null
}

// ---------- Accounts ----------

const encoder = getAddressEncoder()

// The USDC account Solana expects for a wallet (its associated token account).
export async function usdcAccountOf(owner: string): Promise<string> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: toAddress(ATA_PROGRAM),
    seeds: [
      encoder.encode(toAddress(owner)),
      encoder.encode(toAddress(TOKEN_PROGRAM)),
      encoder.encode(toAddress(USDC_MINT)),
    ],
  })
  return pda
}

export type UsdcAccountState = 'missing' | 'open' | 'frozen'

// Whether a USDC account exists, and whether Circle (the company behind USDC) has frozen it. A frozen account can
// neither send nor receive, so a payment to it would only fail on Solana.
export async function usdcAccountState(account: string): Promise<UsdcAccountState> {
  const info = await solanaRpc<{ value: { data: { parsed?: { info?: { state?: string } } } } | null }>(
    'getAccountInfo',
    [account, { commitment: 'confirmed', encoding: 'jsonParsed' }],
    { url: MAINNET_RPC },
  )
  if (!info.value) return 'missing'
  return info.value.data?.parsed?.info?.state === 'frozen' ? 'frozen' : 'open'
}

// A token's decimals, read from its mint account on Solana (SOL has 9).
export async function mintDecimals(mint: string): Promise<number> {
  if (mint === 'So11111111111111111111111111111111111111112') return 9
  const info = await solanaRpc<{ value: { data: { parsed?: { info?: { decimals?: number } } } } | null }>(
    'getAccountInfo',
    [mint, { commitment: 'confirmed', encoding: 'jsonParsed' }],
    { url: MAINNET_RPC },
  )
  const decimals = info.value?.data?.parsed?.info?.decimals
  if (typeof decimals !== 'number') throw new Error('Could not read this token from Solana.')
  return decimals
}

type ParsedUsdcAccount = {
  pubkey: string
  account: { data: { parsed: { info: { state?: string; tokenAmount: { amount: string } } } } }
}

// The payer's USDC: the account holding the most, and the total.
export async function payerUsdc(owner: string): Promise<{ account: string | null; units: bigint }> {
  const result = await solanaRpc<{ value: ParsedUsdcAccount[] }>(
    'getTokenAccountsByOwner',
    [owner, { mint: USDC_MINT }, { commitment: 'confirmed', encoding: 'jsonParsed' }],
    { url: MAINNET_RPC },
  )
  let best: { account: string; units: bigint } | null = null
  let total = 0n
  for (const a of result.value) {
    if (a.account.data.parsed.info.state === 'frozen') continue // cannot send
    const units = BigInt(a.account.data.parsed.info.tokenAmount.amount)
    total += units
    if (!best || units > best.units) best = { account: a.pubkey, units }
  }
  return { account: best && best.units > 0n ? best.account : null, units: total }
}

// ---------- Paying with USDC itself ----------

const COMPUTE_BUDGET = 'ComputeBudget111111111111111111111111111111'

// A compute limit and a priority price, so the transaction is not dropped while Solana is busy. At these values the
// priority part costs at most 0.000006 SOL.
function computeBudget(units: number, microLamports: number): Instruction[] {
  const limit = new Uint8Array(5)
  limit[0] = 2
  new DataView(limit.buffer).setUint32(1, units, true)
  return [
    { data: limit, programAddress: toAddress(COMPUTE_BUDGET) },
    { data: new Uint8Array([3, ...u64le(BigInt(microLamports))]), programAddress: toAddress(COMPUTE_BUDGET) },
  ]
}

function u64le(value: bigint): number[] {
  const out: number[] = []
  let v = value
  for (let i = 0; i < 8; i++) {
    out.push(Number(v & 0xffn))
    v >>= 8n
  }
  return out
}

// One transaction: open the shop's USDC account if it has none (the payer covers that small deposit), the memo
// the request asked for, then a TransferChecked of exactly the amount. The request's reference keys ride along as
// read-only accounts, as Solana Pay asks, so a shop's own system can find the payment.
export async function buildUsdcPayment(input: {
  payer: string
  source: string
  recipient: string
  destination: string
  openDestination: boolean
  units: bigint
  memo: string | null
  references: string[]
}): Promise<Transaction> {
  const payer = toAddress(input.payer)
  const instructions: Instruction[] = [...computeBudget(60_000, 100_000)]
  if (input.openDestination) {
    instructions.push({
      accounts: [
        { address: payer, role: AccountRole.WRITABLE_SIGNER },
        { address: toAddress(input.destination), role: AccountRole.WRITABLE },
        { address: toAddress(input.recipient), role: AccountRole.READONLY },
        { address: toAddress(USDC_MINT), role: AccountRole.READONLY },
        { address: toAddress(SYSTEM_PROGRAM), role: AccountRole.READONLY },
        { address: toAddress(TOKEN_PROGRAM), role: AccountRole.READONLY },
      ],
      data: new Uint8Array([1]), // CreateIdempotent
      programAddress: toAddress(ATA_PROGRAM),
    })
  }
  if (input.memo) instructions.push(getAddMemoInstruction({ memo: input.memo.slice(0, 120) }))
  instructions.push({
    accounts: [
      { address: toAddress(input.source), role: AccountRole.WRITABLE },
      { address: toAddress(USDC_MINT), role: AccountRole.READONLY },
      { address: toAddress(input.destination), role: AccountRole.WRITABLE },
      { address: payer, role: AccountRole.READONLY_SIGNER },
      ...input.references.map((r) => ({ address: toAddress(r), role: AccountRole.READONLY })),
    ],
    data: new Uint8Array([12, ...u64le(input.units), USDC_DECIMALS]), // TransferChecked
    programAddress: toAddress(TOKEN_PROGRAM),
  })
  const { blockhash, lastValidBlockHeight } = await getLatestBlockhash()
  return compileTransaction(
    pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayer(payer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash, lastValidBlockHeight }, m),
      (m) => appendTransactionMessageInstructions(instructions, m),
    ),
  )
}

// Opens a wallet's own USDC account (the shop side, once), so payments made by swapping other tokens can land.
export async function buildOpenUsdcAccount(owner: string): Promise<Transaction> {
  const me = toAddress(owner)
  const account = await usdcAccountOf(owner)
  const { blockhash, lastValidBlockHeight } = await getLatestBlockhash()
  return compileTransaction(
    pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayer(me, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash, lastValidBlockHeight }, m),
      (m) =>
        appendTransactionMessageInstructions(
          [
            ...computeBudget(40_000, 100_000),
            {
              accounts: [
                { address: me, role: AccountRole.WRITABLE_SIGNER },
                { address: toAddress(account), role: AccountRole.WRITABLE },
                { address: me, role: AccountRole.READONLY },
                { address: toAddress(USDC_MINT), role: AccountRole.READONLY },
                { address: toAddress(SYSTEM_PROGRAM), role: AccountRole.READONLY },
                { address: toAddress(TOKEN_PROGRAM), role: AccountRole.READONLY },
              ],
              data: new Uint8Array([1]),
              programAddress: toAddress(ATA_PROGRAM),
            } as Instruction,
          ],
          m,
        ),
    ),
  )
}

// ---------- The shop side: has the payment arrived? ----------

type SignatureInfo = { signature: string; err: unknown; blockTime: number | null }
type TokenBalance = { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { amount: string } }
type ParsedTx = {
  meta: { err: unknown; preTokenBalances?: TokenBalance[]; postTokenBalances?: TokenBalance[] } | null
  transaction: { message: { accountKeys: ({ pubkey: string; signer: boolean } | string)[] } }
}

export type PaymentFound = { signature: string; payer: string | null; units: bigint }

// The newest transaction on the shop's USDC account before the QR code was shown, so only later ones count.
export async function newestSignature(account: string): Promise<string | null> {
  const list = await solanaRpc<SignatureInfo[]>(
    'getSignaturesForAddress',
    [account, { commitment: 'confirmed', limit: 1 }],
    {
      url: MAINNET_RPC,
    },
  )
  return list[0]?.signature ?? null
}

// Looks for a confirmed transaction after `until` that added at least `units` USDC to `recipient`. Works for every
// way of paying: plain USDC from any Solana Pay wallet, and a Mintseer swap that delivers USDC straight to the shop.
export async function findPayment(input: {
  account: string
  recipient: string
  units: bigint
  until: string | null
  seen: Set<string>
}): Promise<PaymentFound | null> {
  const list = await solanaRpc<SignatureInfo[]>(
    'getSignaturesForAddress',
    [input.account, { commitment: 'confirmed', limit: 15, ...(input.until ? { until: input.until } : {}) }],
    { url: MAINNET_RPC },
  )
  for (const item of list) {
    if (item.err || input.seen.has(item.signature)) continue
    const tx = await solanaRpc<ParsedTx | null>(
      'getTransaction',
      [item.signature, { commitment: 'confirmed', encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }],
      { url: MAINNET_RPC },
    ).catch(() => null)
    if (!tx) continue // not readable yet; asked again on the next round
    input.seen.add(item.signature)
    if (tx.meta?.err) continue
    const mine = (b: TokenBalance) => b.mint === USDC_MINT && b.owner === input.recipient
    const post = (tx.meta?.postTokenBalances ?? []).filter(mine)
    let gained = 0n
    for (const p of post) {
      const pre = (tx.meta?.preTokenBalances ?? []).find((b) => b.accountIndex === p.accountIndex)
      gained += BigInt(p.uiTokenAmount.amount) - BigInt(pre?.uiTokenAmount.amount ?? '0')
    }
    if (gained >= input.units) {
      const first = tx.transaction.message.accountKeys[0]
      return {
        payer: typeof first === 'string' ? first : (first?.pubkey ?? null),
        signature: item.signature,
        units: gained,
      }
    }
  }
  return null
}
