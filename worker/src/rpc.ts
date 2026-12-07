import { declaredTooLarge, errorResponse } from './http'

// Solana JSON-RPC through the proxy. Some mobile networks cannot resolve or reach the public Solana RPC hosts, so the
// app falls back to this route. Only the read and submit methods the app uses are forwarded, and each request
// tries the upstreams in order until one answers.

// The Solana Foundation hosts refuse many cloud IP ranges (Cloudflare included), so PublicNode goes first on mainnet.
// Devnet has no keyless alternative; it still works whenever the official host accepts the request.
const UPSTREAMS: Record<string, string[]> = {
  devnet: ['https://api.devnet.solana.com'],
  mainnet: ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'],
}

const METHODS = new Set([
  'getAccountInfo',
  'getBalance',
  'getBlockHeight',
  'getEpochInfo',
  'getFeeForMessage',
  'getHealth',
  'getLatestBlockhash',
  'getMinimumBalanceForRentExemption',
  'getMultipleAccounts',
  'getProgramAccounts',
  'getRecentPrioritizationFees',
  'getSignaturesForAddress',
  'getSignatureStatuses',
  'getSlot',
  'getTokenAccountBalance',
  'getTokenAccountsByOwner',
  'getTokenLargestAccounts',
  'getTokenSupply',
  'getTransaction',
  'getVersion',
  'isBlockhashValid',
  'requestAirdrop',
  'sendTransaction',
  'simulateTransaction',
])

const MAX_BODY_BYTES = 64 * 1024
const MAX_BATCH = 10
const UPSTREAM_TIMEOUT_MS = 12_000

type RpcCall = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown }

// getProgramAccounts is heavy, so it is only forwarded for what the app needs it for: looking up a wallet's .skr
// names in the name program, always narrowed by filters.
const SKR_NAME_PROGRAM = 'ALTNSZ46uaAUU7XUV6awvdorLGqAsPwa9shm7h4uP2FK'

function allowed(call: RpcCall, cluster: string): boolean {
  if (typeof call.method !== 'string' || !METHODS.has(call.method)) return false
  // The faucet only exists on test networks.
  if (call.method === 'requestAirdrop' && cluster === 'mainnet') return false
  if (call.params !== undefined && !Array.isArray(call.params)) return false
  if (call.method === 'getProgramAccounts') {
    const [program, config] = (call.params ?? []) as [unknown, { filters?: unknown[] } | undefined]
    return program === SKR_NAME_PROGRAM && Array.isArray(config?.filters) && config.filters.length >= 2
  }
  return true
}

export async function proxySolanaRpc(request: Request, query: URLSearchParams, env: { SOLANA_RPC_URL?: string }) {
  const cluster = query.get('cluster') ?? 'mainnet'
  const defaults = UPSTREAMS[cluster]
  if (!defaults || [...query.keys()].some((name) => name !== 'cluster')) return errorResponse(400, 'invalid_query')

  if (declaredTooLarge(request, MAX_BODY_BYTES)) return errorResponse(413, 'body_too_large')
  const raw = await request.text()
  if (raw.length > MAX_BODY_BYTES) return errorResponse(413, 'body_too_large')
  let body: RpcCall | RpcCall[]
  try {
    body = JSON.parse(raw)
  } catch {
    return errorResponse(400, 'invalid_json')
  }
  const calls = Array.isArray(body) ? body : [body]
  if (!calls.length || calls.length > MAX_BATCH || !calls.every((call) => allowed(call, cluster))) {
    return errorResponse(400, 'method_not_allowed')
  }

  // An optional private RPC (for example a Helius key) goes first on mainnet.
  const upstreams = cluster === 'mainnet' && env.SOLANA_RPC_URL ? [env.SOLANA_RPC_URL, ...defaults] : defaults
  for (const url of upstreams) {
    try {
      const upstream = await fetch(url, {
        body: raw,
        headers: { 'content-type': 'application/json' },
        method: 'POST',
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      })
      // Refusing, busy or failing hosts hand over to the next one; real answers (including RPC errors) come back as is.
      if ([401, 403, 408, 429].includes(upstream.status) || upstream.status >= 500) continue
      return new Response(await upstream.text(), {
        headers: { 'cache-control': 'no-store', 'content-type': 'application/json; charset=utf-8' },
        status: upstream.status,
      })
    } catch {
      // Unreachable: try the next upstream.
    }
  }
  return errorResponse(502, 'rpc_unavailable')
}
