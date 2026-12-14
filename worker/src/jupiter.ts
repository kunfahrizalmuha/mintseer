import { memoryGet, memorySet } from './cache'
import { dataResponse, declaredTooLarge, errorResponse } from './http'

// Keyless endpoint by default. With JUPITER_API_KEY set, the keyed endpoint is used instead.
const LITE_BASE = 'https://lite-api.jup.ag/swap/v1/quote'
const KEYED_BASE = 'https://api.jup.ag/swap/v1/quote'
const UPSTREAM_TIMEOUT_MS = 8_000
// Quotes go stale fast on small tokens; a short cache still folds bursts of identical requests together.
const TTL_SECONDS = 3
const SOURCE = 'Jupiter'

const SOL_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

// Every accepted quote parameter and the values it may take.
const PARAMS: Record<string, RegExp> = {
  inputMint: SOL_ADDRESS,
  outputMint: SOL_ADDRESS,
  amount: /^[1-9][0-9]{0,19}$/,
  slippageBps: /^[0-9]{1,4}$/,
  swapMode: /^(ExactIn|ExactOut)$/,
  onlyDirectRoutes: /^(true|false)$/,
  restrictIntermediateTokens: /^(true|false)$/,
}
const REQUIRED = ['inputMint', 'outputMint', 'amount']

export function normalizeQuoteQuery(query: URLSearchParams): string | null {
  const entries: [string, string][] = []
  for (const [name, value] of query) {
    const pattern = PARAMS[name]
    if (!pattern || !pattern.test(value)) return null
    entries.push([name, value])
  }
  if (!REQUIRED.every((name) => query.has(name))) return null
  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return new URLSearchParams(entries).toString()
}

const SWAP_LITE = 'https://lite-api.jup.ag/swap/v1/swap'
const SWAP_KEYED = 'https://api.jup.ag/swap/v1/swap'
const MAX_SWAP_BODY_BYTES = 64 * 1024

// Jupiter's free API answers 429 when a burst hits it; Cloudflare often sends the next try from another address,
// so two quick retries turn most "busy" answers into a normal one before the app ever sees them.
async function fetchJupiter(url: string, init: RequestInit): Promise<Response> {
  let response = await fetch(url, { ...init, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) })
  for (const wait of [400, 1000]) {
    if (response.status !== 429 && response.status < 500) return response
    await new Promise((resolve) => setTimeout(resolve, wait))
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) })
  }
  return response
}

// Builds an unsigned swap transaction for the user's own wallet. The app signs it through Mobile Wallet
// Adapter; the proxy never sees a key and only forwards a validated quote and public key.
export async function proxyJupiterSwap(request: Request, env: Env) {
  if (declaredTooLarge(request, MAX_SWAP_BODY_BYTES)) return errorResponse(413, 'body_too_large')
  const raw = await request.text()
  if (raw.length > MAX_SWAP_BODY_BYTES) return errorResponse(413, 'body_too_large')
  let body: { quoteResponse?: Record<string, unknown>; userPublicKey?: unknown; destinationTokenAccount?: unknown }
  try {
    body = JSON.parse(raw)
  } catch {
    return errorResponse(400, 'invalid_json')
  }
  const quote = body.quoteResponse
  const user = body.userPublicKey
  if (
    !quote ||
    typeof user !== 'string' ||
    !SOL_ADDRESS.test(user) ||
    typeof quote.inputMint !== 'string' ||
    !SOL_ADDRESS.test(quote.inputMint) ||
    typeof quote.outputMint !== 'string' ||
    !SOL_ADDRESS.test(quote.outputMint)
  ) {
    return errorResponse(400, 'invalid_swap_request')
  }
  // Tap to pay: the swap's output goes straight to the shop's USDC account instead of the payer's own. Only a
  // plain address is accepted; the app checks the transaction again before the wallet sees it.
  const destination = body.destinationTokenAccount
  if (destination !== undefined && (typeof destination !== 'string' || !SOL_ADDRESS.test(destination))) {
    return errorResponse(400, 'invalid_swap_request')
  }

  const apiKey = env.JUPITER_API_KEY
  const headers: Record<string, string> = { accept: 'application/json', 'content-type': 'application/json' }
  if (apiKey) headers['x-api-key'] = apiKey

  let upstream: Response
  try {
    upstream = await fetchJupiter(apiKey ? SWAP_KEYED : SWAP_LITE, {
      body: JSON.stringify({
        dynamicComputeUnitLimit: true,
        prioritizationFeeLamports: 'auto',
        quoteResponse: quote,
        userPublicKey: user,
        wrapAndUnwrapSol: true,
        ...(typeof destination === 'string' ? { destinationTokenAccount: destination } : {}),
      }),
      headers,
      method: 'POST',
    })
  } catch {
    return errorResponse(502, 'upstream_unavailable')
  }
  if (upstream.status === 429) return errorResponse(503, 'upstream_rate_limited', { 'retry-after': '10' })
  if (upstream.status >= 500) return errorResponse(502, 'upstream_unavailable')
  return dataResponse(await upstream.text(), upstream.status, 0, SOURCE, 'NONE')
}

export async function proxyJupiterQuote(query: URLSearchParams, env: Env) {
  const normalized = normalizeQuoteQuery(query)
  if (normalized === null) return errorResponse(400, 'invalid_query')

  const cacheKey = `jup/quote?${normalized}`
  const cached = memoryGet(cacheKey)
  if (cached) return dataResponse(cached.body, cached.status, TTL_SECONDS, SOURCE, 'HIT-MEMORY')

  const apiKey = env.JUPITER_API_KEY
  const headers: Record<string, string> = { accept: 'application/json' }
  if (apiKey) headers['x-api-key'] = apiKey

  let upstream: Response
  try {
    upstream = await fetchJupiter(`${apiKey ? KEYED_BASE : LITE_BASE}?${normalized}`, { headers })
  } catch {
    return errorResponse(502, 'upstream_unavailable')
  }

  if (upstream.status === 401 || upstream.status === 403) return errorResponse(502, 'upstream_auth_failed')
  if (upstream.status === 429) return errorResponse(503, 'upstream_rate_limited', { 'retry-after': '10' })
  if (upstream.status >= 500) return errorResponse(502, 'upstream_unavailable')

  const body = await upstream.text()
  // A 400 here usually means "no route": a real answer about the token, so it is cached like a quote.
  if (upstream.status === 200 || upstream.status === 400) memorySet(cacheKey, body, upstream.status, TTL_SECONDS)
  return dataResponse(body, upstream.status, TTL_SECONDS, SOURCE, 'MISS')
}
