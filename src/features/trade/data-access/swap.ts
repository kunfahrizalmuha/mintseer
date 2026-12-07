import {
  getBase64Decoder,
  getCompiledTransactionMessageDecoder,
  getBase64Encoder,
  getTransactionDecoder,
  getTransactionEncoder,
  type Blockhash,
  type Transaction,
} from '@solana/kit'

import { apiGet, apiPost } from '@/features/api/api-client'
import { PUBLIC_RPC, solanaRpc } from '@/features/api/solana-rpc'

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

export async function getQuote(
  inputMint: string,
  outputMint: string,
  amountBaseUnits: bigint,
  slippageBps = 100,
): Promise<JupQuote> {
  const quote = await apiGet<JupQuote>(
    '/v1/jup/quote',
    { amount: amountBaseUnits.toString(), inputMint, outputMint, slippageBps },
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
// signer, and every instruction calls Jupiter or a standard Solana program. A tampered proxy cannot slip in a
// transfer to someone else this way; the wallet's own preview is the second check.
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
export async function buildSwapTransaction(quote: JupQuote, userPublicKey: string): Promise<Transaction> {
  const { swapTransaction } = await apiPost<{ swapTransaction?: string }>('/v1/jup/swap', {
    quoteResponse: quote,
    userPublicKey,
  })
  if (!swapTransaction) throw new Error('Could not build the swap. Get a new quote and try again.')
  const tx = getTransactionDecoder().decode(getBase64Encoder().encode(swapTransaction))
  assertSwapTransaction(tx, userPublicKey)
  return tx
}

// Direct to the RPC host when the phone can reach it, through the Mintseer proxy when it cannot.
async function rpc<T>(method: string, params: unknown[], url = MAINNET_RPC): Promise<T> {
  try {
    return await solanaRpc<T>(method, params, { url })
  } catch (error) {
    throw new Error(plainRpcError(error instanceof Error ? error.message : 'The network rejected the transaction.'))
  }
}

function plainRpcError(message: string): string {
  if (/insufficient|0x1\b|debit an account/i.test(message))
    return 'Not enough SOL in this wallet to pay for the swap and its fee.'
  if (/blockhash/i.test(message)) return 'The quote expired. Get a new quote and sign again.'
  if (/simulation failed/i.test(message)) {
    return 'The network test-ran the swap and rejected it. This usually means the wallet does not hold enough SOL on mainnet for the amount plus fees.'
  }
  if (/slippage|0x1771/i.test(message)) return 'The price moved more than your slippage limit. Try again.'
  return message.length > 160 ? `${message.slice(0, 160)}...` : message
}

// The wallet signs through Mobile Wallet Adapter; Mintseer submits the signed bytes to the given cluster.
export async function sendSignedTransaction(signed: Transaction, url = MAINNET_RPC): Promise<string> {
  const base64 = getBase64Decoder().decode(getTransactionEncoder().encode(signed))
  return rpc<string>(
    'sendTransaction',
    [base64, { encoding: 'base64', maxRetries: 3, preflightCommitment: 'confirmed' }],
    url,
  )
}

export async function getTokenBalance(owner: string, mint: string): Promise<number> {
  const result = await rpc<{
    value: { account: { data: { parsed: { info: { tokenAmount: { uiAmount: number | null } } } } } }[]
  }>('getTokenAccountsByOwner', [owner, { mint }, { encoding: 'jsonParsed' }])
  return result.value.reduce((sum, a) => sum + (a.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0)
}

export async function getSolBalance(owner: string, url = MAINNET_RPC): Promise<number> {
  const result = await rpc<{ value: number }>('getBalance', [owner], url)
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
export async function getLatestBlockhash(url = MAINNET_RPC): Promise<{ blockhash: Blockhash; lastValidBlockHeight: bigint }> {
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
