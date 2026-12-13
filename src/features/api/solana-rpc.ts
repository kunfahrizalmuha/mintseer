import { createSolanaRpc, createSolanaRpcFromTransport, type RpcTransport } from '@solana/kit'

import { sleep, waitForForeground } from '@/features/shell/data-access/foreground'

import { apiFetch } from './api-client'

// Every Solana RPC call in the app goes through here. The phone talks to the public RPC host directly; when that
// fails (some mobile networks cannot resolve or reach api.mainnet-beta.solana.com) the call is sent through the
// Mintseer proxy instead, and the proxy keeps being used for a while so later calls do not wait on a dead host.

export type SolanaNetwork = 'mainnet' | 'devnet' | 'testnet'

export const PUBLIC_RPC: Record<SolanaNetwork, string> = {
  devnet: 'https://api.devnet.solana.com',
  mainnet: 'https://api.mainnet-beta.solana.com',
  testnet: 'https://api.testnet.solana.com',
}

const DIRECT_TIMEOUT_MS = 10_000
const PROXY_TIMEOUT_MS = 15_000
const DIRECT_RETRY_MS = 10 * 60 * 1000
// Networks the proxy can serve.
const PROXIED: SolanaNetwork[] = ['mainnet', 'devnet']
const directDownUntil: Partial<Record<SolanaNetwork, number>> = {}

export class RpcError extends Error {
  // The network's own words, kept for the activity log and for callers that branch on them.
  readonly detail: string
  // 'network': no answer came back (worth retrying); 'chain': Solana answered and refused.
  readonly kind: 'network' | 'chain'
  constructor(message: string, detail = message, kind: 'network' | 'chain' = 'network') {
    super(message)
    this.name = 'RpcError'
    this.detail = detail
    this.kind = kind
  }
}

// Turns the Solana network's error text ("Transaction simulation failed: ... custom program error: 0x1771") into
// a sentence that says what happened and what to do. Checked from the most specific to the most general.
export function plainChainError(raw: string): string {
  const m = raw ?? ''
  if (/insufficient funds for rent|InsufficientFundsForRent/i.test(m)) {
    return 'This would leave the wallet below the small SOL reserve Solana requires (about 0.001 SOL). Use a little less.'
  }
  if (/insufficient lamports|insufficient funds|debit an account|no record of a prior credit|custom program error: 0x1\b/i.test(m)) {
    return 'Not enough SOL in this wallet to cover the amount and the network fee.'
  }
  if (/0x1771|slippage/i.test(m)) return 'The price moved more than your slippage limit. Get a new quote and try again.'
  if (/blockhash not found|block height exceeded|blockhash.*expired/i.test(m)) {
    return 'The request expired before it reached the network. Try again.'
  }
  if (/already been processed|AlreadyProcessed/i.test(m)) {
    return 'This transaction was already sent. Check the wallet history before trying again.'
  }
  if (/signature verification|invalid signature|missing signature/i.test(m)) {
    return 'The wallet signature did not match, so nothing was sent. Try again.'
  }
  if (/too many requests|rate limit|429/i.test(m)) return 'The Solana network is busy. Wait a few seconds, then try again.'
  if (/simulation failed/i.test(m)) {
    return 'The network test-ran this transaction and refused it, so nothing was sent. The wallet may not hold enough SOL for the amount plus fees, or the price moved. Try a smaller amount.'
  }
  return 'The Solana network refused the request. Try again in a moment.'
}

// Maps an RPC address to one of the public networks, so the fallback knows which network to ask the proxy for.
export function networkForUrl(url: string | null | undefined): SolanaNetwork | null {
  if (!url) return 'mainnet'
  const entry = (Object.entries(PUBLIC_RPC) as [SolanaNetwork, string][]).find(([, known]) => known === url.trim())
  return entry ? entry[0] : null
}

async function postJson(url: string, payload: unknown, timeoutMs: number, outer?: AbortSignal): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onAbort = () => controller.abort()
  outer?.addEventListener('abort', onAbort)
  try {
    const response = await fetch(url, {
      body: JSON.stringify(payload),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
      signal: controller.signal,
    })
    // A host that refuses this network (403) or is overloaded counts as unreachable.
    if (response.status === 403 || response.status === 429 || response.status >= 500) {
      throw new Error(`rpc host answered ${response.status}`)
    }
    // Some mobile networks answer for a host they block with their own web page; that is not an RPC answer.
    if (!(response.headers.get('content-type') ?? '').includes('json')) throw new Error('rpc host answered with a page')
    return await response.json()
  } finally {
    clearTimeout(timer)
    outer?.removeEventListener('abort', onAbort)
  }
}

async function viaProxy(network: SolanaNetwork, payload: unknown, outer?: AbortSignal): Promise<unknown> {
  const response = await apiFetch(
    `/v1/rpc?cluster=${network}`,
    { body: JSON.stringify(payload), headers: { 'content-type': 'application/json' }, method: 'POST' },
    PROXY_TIMEOUT_MS,
    outer,
  )
  if (!response.ok && response.status !== 400) throw new RpcError('The Solana network is not answering. Try again.')
  try {
    return await response.json()
  } catch {
    throw new RpcError('The Solana network sent an answer Mintseer could not read. Try again.')
  }
}

// Sends one JSON-RPC payload and returns the raw JSON-RPC response object.
export async function solanaRpcRaw(
  payload: unknown,
  options: { network?: SolanaNetwork; url?: string; signal?: AbortSignal } = {},
): Promise<unknown> {
  const network = options.network ?? networkForUrl(options.url)
  const url = options.url ?? (network ? PUBLIC_RPC[network] : PUBLIC_RPC.mainnet)
  // A custom RPC address set by the user is used as is.
  if (!network || !PROXIED.includes(network)) return postJson(url, payload, DIRECT_TIMEOUT_MS, options.signal)

  const preferProxy = (directDownUntil[network] ?? 0) > Date.now()
  if (!preferProxy) {
    try {
      return await postJson(url, payload, DIRECT_TIMEOUT_MS, options.signal)
    } catch (error) {
      if (options.signal?.aborted) throw error
      directDownUntil[network] = Date.now() + DIRECT_RETRY_MS
    }
  }
  try {
    return await viaProxy(network, payload, options.signal)
  } catch (error) {
    if (!preferProxy || options.signal?.aborted) throw error
    // The proxy failed after the direct host was marked down: give the direct host one more chance.
    return postJson(url, payload, DIRECT_TIMEOUT_MS, options.signal)
  }
}

type RpcBody<T> = { result?: T; error?: { message?: string } }

export async function solanaRpc<T>(
  method: string,
  params: unknown[],
  options: { network?: SolanaNetwork; url?: string; signal?: AbortSignal } = {},
): Promise<T> {
  let body: RpcBody<T>
  try {
    body = (await solanaRpcRaw({ id: 1, jsonrpc: '2.0', method, params }, options)) as RpcBody<T>
  } catch (error) {
    if (error instanceof RpcError) throw error
    throw new RpcError('Could not reach the Solana network. Check your connection and try again.')
  }
  if (body.error) {
    const raw = body.error.message ?? ''
    throw new RpcError(plainChainError(raw), raw, 'chain')
  }
  return body.result as T
}

// A Solana Kit transport with the same fallback, for code that uses Kit's typed RPC (Seeker name and token lookups).
// Sends a signed transaction and returns its signature. A signed transaction stays valid for about a minute, so a
// network hiccup (often right after the wallet app hands control back) is retried instead of losing the swap.
// Sending the same transaction twice is safe: if an earlier try already landed, Solana says "already processed"
// and the known signature is returned.
export async function sendTransactionWithRetry(
  base64: string,
  signature: string,
  config: Record<string, unknown>,
  options: { network?: SolanaNetwork; url?: string } = {},
): Promise<string> {
  await waitForForeground()
  let last: unknown
  for (const wait of [0, 1500, 3000, 5000, 8000]) {
    if (wait) await sleep(wait)
    try {
      return await solanaRpc<string>('sendTransaction', [base64, { encoding: 'base64', ...config }], options)
    } catch (error) {
      last = error
      const raw = error instanceof RpcError ? error.detail : ''
      if (/already been processed|AlreadyProcessed/i.test(raw)) return signature
      const retry = error instanceof RpcError && (error.kind === 'network' || /too many requests|429|rate limit/i.test(raw))
      if (!retry) throw error
    }
  }
  throw last
}

// Failures to reach the network become one plain RpcError; answers with an `error` field pass through to Kit.
function failoverTransport(network: SolanaNetwork): RpcTransport {
  return (async ({ payload, signal }) => {
    try {
      return await solanaRpcRaw(payload, { network, signal })
    } catch (error) {
      if (signal?.aborted || error instanceof RpcError) throw error
      throw new RpcError('Could not reach the Solana network. Check your connection and try again.')
    }
  }) as RpcTransport
}

export const mainnetKitRpc = createSolanaRpcFromTransport(failoverTransport('mainnet'))

// A Kit RPC for any cluster address: public networks get the proxy fallback, custom addresses are used as is.
export function kitRpcFor(url: string) {
  const network = networkForUrl(url)
  return network && PROXIED.includes(network)
    ? createSolanaRpcFromTransport(failoverTransport(network))
    : createSolanaRpc(url)
}
