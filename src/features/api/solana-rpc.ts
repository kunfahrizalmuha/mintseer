import { createSolanaRpc, createSolanaRpcFromTransport, type RpcTransport } from '@solana/kit'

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
  constructor(message: string) {
    super(message)
    this.name = 'RpcError'
  }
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
  return response.json()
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
  if (body.error) throw new RpcError(body.error.message ?? 'The Solana network rejected the request.')
  return body.result as T
}

// A Solana Kit transport with the same fallback, for code that uses Kit's typed RPC (Seeker name and token lookups).
function failoverTransport(network: SolanaNetwork): RpcTransport {
  return (async ({ payload, signal }) => solanaRpcRaw(payload, { network, signal })) as RpcTransport
}

export const mainnetKitRpc = createSolanaRpcFromTransport(failoverTransport('mainnet'))

// A Kit RPC for any cluster address: public networks get the proxy fallback, custom addresses are used as is.
export function kitRpcFor(url: string) {
  const network = networkForUrl(url)
  return network && PROXIED.includes(network)
    ? createSolanaRpcFromTransport(failoverTransport(network))
    : createSolanaRpc(url)
}
