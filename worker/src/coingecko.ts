import { edgeGet, edgePut, memoryGet, memorySet } from './cache'
import { dataResponse, errorResponse } from './http'

const UPSTREAM_BASE = 'https://pro-api.coingecko.com/api/v3/'
const UPSTREAM_TIMEOUT_MS = 10_000
const SOURCE = 'CoinGecko'

// Solana addresses are base58: no 0, O, I or l.
const SOL = '[1-9A-HJ-NP-Za-km-z]{32,44}'
const TIMEFRAME = '(minute|hour|day)'

type Rule = { pattern: RegExp; ttlSeconds: number }

const token = (suffix: string) => new RegExp(`^onchain/networks/solana/tokens/${SOL}${suffix}$`)
const pool = (suffix: string) => new RegExp(`^onchain/networks/solana/pools/${SOL}${suffix}$`)
const wallet = (suffix: string) => new RegExp(`^onchain/wallets/${SOL}${suffix}$`)

// Only these Coingecko paths can be reached through the proxy. Anything else is a 404,
// so nobody can use our key for arbitrary requests.
const RULES: Rule[] = [
  { pattern: new RegExp(`^onchain/simple/networks/solana/token_price/${SOL}(,${SOL}){0,49}$`), ttlSeconds: 15 },
  { pattern: token(''), ttlSeconds: 30 },
  // Watchlist refresh: up to 30 tokens in one call.
  { pattern: new RegExp(`^onchain/networks/solana/tokens/multi/${SOL}(,${SOL}){0,29}$`), ttlSeconds: 30 },
  { pattern: token('/info'), ttlSeconds: 300 },
  { pattern: token('/pools'), ttlSeconds: 60 },
  { pattern: token('/top_holders'), ttlSeconds: 120 },
  { pattern: token('/holders_chart'), ttlSeconds: 600 },
  { pattern: token('/trades'), ttlSeconds: 15 },
  { pattern: token(`/ohlcv/${TIMEFRAME}`), ttlSeconds: 60 },
  { pattern: pool(''), ttlSeconds: 30 },
  { pattern: pool('/trades'), ttlSeconds: 15 },
  { pattern: pool(`/ohlcv/${TIMEFRAME}`), ttlSeconds: 60 },
  { pattern: /^onchain\/networks\/solana\/(trending_pools|new_pools)$/, ttlSeconds: 60 },
  { pattern: /^onchain\/search\/pools$/, ttlSeconds: 60 },
  { pattern: wallet('/(pnl|balances)'), ttlSeconds: 60 },
  { pattern: /^simple\/price$/, ttlSeconds: 30 },
  // Explore: top coins, tokenized stocks and other real-world assets, news, fiat rates for the currency switch.
  { pattern: /^coins\/markets$/, ttlSeconds: 60 },
  // Coin detail by id. Bulk lists (coins/list, coins/categories) are not needed and stay closed.
  { pattern: /^coins\/(?!list$|categories$)[a-z0-9-]{1,80}$/, ttlSeconds: 300 },
  { pattern: /^rwas\/markets$/, ttlSeconds: 120 },
  { pattern: /^rwas\/[a-z0-9-]{1,80}$/, ttlSeconds: 300 },
  { pattern: /^news$/, ttlSeconds: 300 },
  { pattern: /^exchange_rates$/, ttlSeconds: 600 },
  // Wallet history.
  { pattern: new RegExp(`^onchain/networks/solana/wallets/${SOL}/trades$`), ttlSeconds: 30 },
  { pattern: /^search$/, ttlSeconds: 300 },
]

const MAX_QUERY_PARAMS = 12
// Only parameter names the app sends, plus a few close relatives (vs_currencies and precision: simple/price for Tap
// to pay, what one USDC is worth in the shop's own currency). Random names would make every request a new
// cache entry and cost a CoinGecko credit each.
const PARAM_NAMES = new Set([
  'address', 'aggregate', 'asset_type', 'before_timestamp', 'category', 'community_data', 'currency', 'days',
  'developer_data', 'feed', 'holders', 'id', 'ids', 'include', 'include_empty_intervals', 'limit', 'localization',
  'market_data', 'network', 'networks', 'order', 'page', 'per_page', 'price_change_percentage', 'query', 'sort',
  'sparkline', 'tickers', 'token', 'tokens', 'vs_currency', 'vs_currencies', 'precision',
])
const MAX_PARAM_VALUE_LENGTH = 256

export function findRule(cgPath: string): Rule | undefined {
  return RULES.find((rule) => rule.pattern.test(cgPath))
}

// Returns a stable, sorted query string, or null when the query is not acceptable.
export function normalizeQuery(params: URLSearchParams): string | null {
  const entries: [string, string][] = []
  for (const [name, value] of params) {
    if (name.startsWith('x_cg')) continue
    if (!PARAM_NAMES.has(name) || value.length > MAX_PARAM_VALUE_LENGTH) return null
    entries.push([name, value])
  }
  if (entries.length > MAX_QUERY_PARAMS) return null
  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return new URLSearchParams(entries).toString()
}

export async function proxyCoingecko(cgPath: string, query: URLSearchParams, env: Env, ctx: ExecutionContext) {
  const rule = findRule(cgPath)
  if (!rule) return errorResponse(404, 'endpoint_not_allowed')

  const normalizedQuery = normalizeQuery(query)
  if (normalizedQuery === null) return errorResponse(400, 'invalid_query')

  if (!env.COINGECKO_API_KEY) return errorResponse(500, 'server_not_configured')

  const pathAndQuery = normalizedQuery ? `${cgPath}?${normalizedQuery}` : cgPath
  const cacheKey = `https://cache.mintseer.internal/cg/${pathAndQuery}`

  const fromMemory = memoryGet(cacheKey)
  if (fromMemory) return dataResponse(fromMemory.body, fromMemory.status, rule.ttlSeconds, SOURCE, 'HIT-MEMORY')

  const fromEdge = await edgeGet(cacheKey)
  if (fromEdge !== undefined) {
    memorySet(cacheKey, fromEdge, 200, rule.ttlSeconds)
    return dataResponse(fromEdge, 200, rule.ttlSeconds, SOURCE, 'HIT-EDGE')
  }

  let upstream: Response
  try {
    upstream = await fetch(UPSTREAM_BASE + pathAndQuery, {
      headers: { accept: 'application/json', 'x-cg-pro-api-key': env.COINGECKO_API_KEY },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    })
  } catch {
    return errorResponse(502, 'upstream_unavailable')
  }

  if (upstream.status === 401 || upstream.status === 403) return errorResponse(502, 'upstream_auth_failed')
  if (upstream.status === 429) return errorResponse(503, 'upstream_rate_limited', { 'retry-after': '30' })
  if (upstream.status >= 500) return errorResponse(502, 'upstream_unavailable')

  const body = await upstream.text()

  if (upstream.status === 200) {
    memorySet(cacheKey, body, 200, rule.ttlSeconds)
    edgePut(ctx, cacheKey, body, rule.ttlSeconds)
    return dataResponse(body, 200, rule.ttlSeconds, SOURCE, 'MISS')
  }

  // 404 means the token or pool is unknown to Coingecko. Remember it briefly to absorb repeated scans.
  if (upstream.status === 404) memorySet(cacheKey, body, 404, 60)
  return dataResponse(body, upstream.status, rule.ttlSeconds, SOURCE, 'MISS')
}
