import {
  getBase64Decoder,
  getCompiledTransactionMessageDecoder,
  getBase64Encoder,
  getSignatureFromTransaction,
  getTransactionDecoder,
  getTransactionEncoder,
  type Blockhash,
  type Transaction,
} from '@solana/kit'

import { ApiError, apiGet, apiPost } from '@/features/api/api-client'
import { plainChainError, PUBLIC_RPC, sendTransactionWithRetry, solanaRpc } from '@/features/api/solana-rpc'
import { sleep } from '@/features/shell/data-access/foreground'

export const MAINNET_RPC = PUBLIC_RPC.mainnet

export type JupQuote = {
  inputMint: string
  outputMint: string
  inAmount: string
  outAmount: string
  otherAmountThreshold: string
  priceImpactPct: string
  slippageBps: number
  routePlan?: { swapInfo?: { label?: string } }[]
  error?: string
  errorCode?: string
}

// ExactIn: `amountBaseUnits` is what goes in. ExactOut (Tap to pay): it is exactly what must come out, and the quote
// says how much goes in; `otherAmountThreshold` is then the most that can go in after slippage.
export async function getQuote(
  inputMint: string,
  outputMint: string,
  amountBaseUnits: bigint,
  slippageBps = 100,
  swapMode: 'ExactIn' | 'ExactOut' = 'ExactIn',
): Promise<JupQuote> {
  const quote = await apiGet<JupQuote>(
    '/v1/jup/quote',
    {
      amount: amountBaseUnits.toString(),
      inputMint,
      outputMint,
      slippageBps,
      ...(swapMode === 'ExactOut' ? { swapMode } : {}),
    },
    { allowStatuses: [400] },
  )
  if (!quote || quote.error || !quote.outAmount) {
    throw new Error(
      quote?.errorCode === 'TOKEN_NOT_TRADABLE'
        ? 'This token cannot be traded right now.'
        : 'No swap route for this amount right now.',
    )
  }
  return quote
}

// The programs a Jupiter swap may call. Programs an instruction calls must sit in the message's own account list
// (never in a lookup table), so this list covers every instruction, also in v0 transactions.
const SWAP_PROGRAMS = new Set<string>([
  'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', // Jupiter aggregator v6
  'ComputeBudget111111111111111111111111111111',
  '11111111111111111111111111111111', // System (wrapping SOL)
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', // Token
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', // Token-2022
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL', // Associated token accounts
  'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
  'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo',
])

// Mintseer's own check before the wallet sees a swap built by the proxy: the user pays the fee and is the only
// signer, and every instruction calls Jupiter or a standard Solana program. This stops unknown programs, but the
// System and Token programs it allows can also move funds, so the wallet's own preview stays the real safeguard.
export function assertSwapTransaction(tx: Transaction, owner: string) {
  const message = getCompiledTransactionMessageDecoder().decode(tx.messageBytes) as unknown as {
    header?: { numSignerAccounts?: number }
    staticAccounts?: string[]
    instructions?: { programAddressIndex: number }[]
  }
  const accounts = message.staticAccounts ?? []
  if (accounts[0] !== owner || (message.header?.numSignerAccounts ?? 1) !== 1) {
    throw new Error('This swap was not built for your wallet alone, so Mintseer stopped it before signing.')
  }
  for (const instruction of message.instructions ?? []) {
    const program = accounts[instruction.programAddressIndex]
    if (!program || !SWAP_PROGRAMS.has(program)) {
      throw new Error('This swap calls a program Mintseer does not expect, so it was stopped before signing.')
    }
  }
}

// Jupiter builds an unsigned transaction for the user's wallet; the proxy only forwards it, and Mintseer checks it.
// `destinationTokenAccount` (Tap to pay) sends the output to another wallet's token account, such as a shop's USDC.
export async function buildSwapTransaction(
  quote: JupQuote,
  userPublicKey: string,
  options: { destinationTokenAccount?: string } = {},
): Promise<Transaction> {
  // Building is safe to repeat; when Jupiter is briefly busy (rate limited), wait and ask again before giving up.
  let built: { swapTransaction?: string } | undefined
  for (const wait of [0, 1200, 2500]) {
    if (wait) await sleep(wait)
    try {
      built = await apiPost<{ swapTransaction?: string }>('/v1/jup/swap', {
        quoteResponse: quote,
        userPublicKey,
        ...(options.destinationTokenAccount ? { destinationTokenAccount: options.destinationTokenAccount } : {}),
      })
      break
    } catch (error) {
      const busy = error instanceof ApiError && (error.status === 503 || error.status === 502 || error.status === 429)
      if (!busy || wait === 2500) throw error
    }
  }
  const swapTransaction = built?.swapTransaction
  if (!swapTransaction) throw new Error('Could not build the swap. Get a new quote and try again.')
  const tx = getTransactionDecoder().decode(getBase64Encoder().encode(swapTransaction))
  assertSwapTransaction(tx, userPublicKey)
  return tx
}

// Direct to the RPC host when the phone can reach it, through the Mintseer proxy when it cannot. Errors arrive as
// plain sentences (see plainChainError).
function rpc<T>(method: string, params: unknown[], url = MAINNET_RPC): Promise<T> {
  return solanaRpc<T>(method, params, { url })
}

// SOL a swap needs on top of the amount: the network fee, a priority fee, and rent for token accounts the swap
// opens (part of it comes back). Jupiter swaps rarely use more than this.
export const SWAP_SOL_RESERVE = 0.006
// The smallest balance a Solana wallet may keep once it holds anything (rent for a plain account).
export const RENT_MINIMUM_SOL = 0.00089088
// The base fee for one signature.
export const BASE_FEE_SOL = 0.000005

const sol = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 6 })

// Checked before the wallet opens, so a swap that cannot work fails here with a clear reason instead of after
// signing. Returns the reason, or null when the wallet can afford it. A failed balance lookup does not block.
export async function swapProblem(input: {
  owner: string
  side: 'buy' | 'sell'
  amount: number
  mint: string
  symbol: string
}): Promise<string | null> {
  const [solBalance, tokenBalance] = await Promise.all([
    getSolBalance(input.owner).catch(() => null),
    input.side === 'sell' ? getTokenBalance(input.owner, input.mint).catch(() => null) : Promise.resolve(null),
  ])
  if (input.side === 'buy') {
    if (solBalance === null) return null
    const needed = input.amount + SWAP_SOL_RESERVE
    if (solBalance < needed) {
      const most = Math.max(0, solBalance - SWAP_SOL_RESERVE)
      return solBalance < SWAP_SOL_RESERVE
        ? `This wallet holds ${sol(solBalance)} SOL. Add SOL to it first: a swap needs the amount plus about ${SWAP_SOL_RESERVE} SOL for fees.`
        : `This wallet holds ${sol(solBalance)} SOL. With about ${SWAP_SOL_RESERVE} SOL kept for fees, you can buy with up to ${sol(most)} SOL.`
    }
    return null
  }
  if (tokenBalance !== null && tokenBalance < input.amount) {
    return tokenBalance > 0
      ? `This wallet holds ${sol(tokenBalance)} ${input.symbol}. Enter that amount or less.`
      : `This wallet holds no ${input.symbol} to sell.`
  }
  if (solBalance !== null && solBalance < 0.003) {
    return `Selling needs about 0.003 SOL in the wallet for network fees. This wallet holds ${sol(solBalance)} SOL.`
  }
  return null
}

// Used when the wallet app only signs: Mintseer submits the signed bytes to the given cluster, with retries.
export async function sendSignedTransaction(signed: Transaction, url = MAINNET_RPC): Promise<string> {
  const base64 = getBase64Decoder().decode(getTransactionEncoder().encode(signed))
  return sendTransactionWithRetry(
    base64,
    getSignatureFromTransaction(signed),
    { maxRetries: 3, preflightCommitment: 'confirmed' },
    { url },
  )
}

export type Confirmation = { state: 'confirmed' } | { state: 'failed'; reason: string } | { state: 'pending' }

// Why a transaction that reached Solana did not go through, from its error object ({"InstructionError":[3,
// {"Custom":6001}]} and the like), in the same plain words as a refused send.
function executionError(err: unknown): string {
  const raw = JSON.stringify(err)
  const custom = /"Custom":(\d+)/.exec(raw)
  const hint = custom ? ` custom program error: 0x${Number(custom[1]).toString(16)}` : ''
  const plain = plainChainError(`${raw}${hint}`)
  return plain.startsWith('The Solana network refused')
    ? 'The swap reached Solana but did not go through, so only the network fee was paid. Get a fresh price and try again.'
    : `${plain} Only the network fee was paid.`
}

// Polls Solana until the transaction is confirmed, fails, or `timeoutMs` passes. A sent transaction can still fail
// when it runs (the price moved past the limit), so "sent" alone is not success.
export async function waitForConfirmation(
  signature: string,
  url = MAINNET_RPC,
  timeoutMs = 45_000,
): Promise<Confirmation> {
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    try {
      const result = await rpc<{ value: ({ confirmationStatus?: string | null; err: unknown } | null)[] }>(
        'getSignatureStatuses',
        [[signature]],
        url,
      )
      const status = result.value[0]
      if (status?.err) return { reason: executionError(status.err), state: 'failed' }
      if (status?.confirmationStatus === 'confirmed' || status?.confirmationStatus === 'finalized') {
        return { state: 'confirmed' }
      }
    } catch {
      // A missed poll is fine; the next one asks again.
    }
    await sleep(1500)
  }
  return { state: 'pending' }
}

export async function getTokenBalance(owner: string, mint: string): Promise<number> {
  const result = await rpc<{
    value: { account: { data: { parsed: { info: { tokenAmount: { uiAmount: number | null } } } } } }[]
  }>('getTokenAccountsByOwner', [owner, { mint }, { commitment: 'confirmed', encoding: 'jsonParsed' }])
  return result.value.reduce((sum, a) => sum + (a.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0)
}

export async function getSolBalance(owner: string, url = MAINNET_RPC): Promise<number> {
  // Confirmed, not the default finalized: right after a swap the new balance shows up about 13 seconds sooner.
  const result = await rpc<{ value: number }>('getBalance', [owner, { commitment: 'confirmed' }], url)
  return result.value / 1e9
}

export function toBaseUnits(amount: string, decimals: number): bigint | null {
  const clean = amount.trim().replace(',', '.')
  if (!/^\d*\.?\d+$/.test(clean)) return null
  const [whole = '0', frac = ''] = clean.split('.')
  const units =
    BigInt(whole) * 10n ** BigInt(decimals) + BigInt((frac + '0'.repeat(decimals)).slice(0, decimals) || '0')
  return units > 0n ? units : null
}

export function fromBaseUnits(units: string, decimals: number): number {
  return Number(units) / 10 ** decimals
}

// A fresh blockhash for a transaction the user builds in Mintseer (sending SOL), with the same RPC fallback.
export async function getLatestBlockhash(
  url = MAINNET_RPC,
): Promise<{ blockhash: Blockhash; lastValidBlockHeight: bigint }> {
  const result = await rpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>(
    'getLatestBlockhash',
    [{ commitment: 'confirmed' }],
    url,
  )
  return {
    blockhash: result.value.blockhash as Blockhash,
    lastValidBlockHeight: BigInt(result.value.lastValidBlockHeight),
  }
}
