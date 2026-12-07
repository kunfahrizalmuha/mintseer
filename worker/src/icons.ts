import { memoryGet, memorySet } from './cache'
import { dataResponse, errorResponse } from './http'

// Logos for tokens CoinGecko has no image for yet (most tokens under a day old). One batched lookup in
// Jupiter's token list; the app falls back to the token's own on-chain metadata for anything still missing.
const LITE_SEARCH = 'https://lite-api.jup.ag/tokens/v2/search'
const KEYED_SEARCH = 'https://api.jup.ag/tokens/v2/search'
const UPSTREAM_TIMEOUT_MS = 6_000
const MAX_MINTS = 50
const FOUND_TTL_SECONDS = 24 * 60 * 60
const MISSING_TTL_SECONDS = 30 * 60
const SOL_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

type JupiterToken = { id?: unknown; icon?: unknown }

function usableIcon(icon: unknown): string | null {
  return typeof icon === 'string' && /^https:\/\/\S+$/.test(icon) && icon.length < 600 ? icon : null
}

export async function proxyTokenIcons(query: URLSearchParams, env: Env) {
  const names = [...query.keys()]
  const mints = [...new Set((query.get('mints') ?? '').split(',').filter(Boolean))]
  if (
    names.some((name) => name !== 'mints') ||
    !mints.length ||
    mints.length > MAX_MINTS ||
    !mints.every((mint) => SOL_ADDRESS.test(mint))
  ) {
    return errorResponse(400, 'invalid_query')
  }

  const icons: Record<string, string | null> = {}
  const missing: string[] = []
  for (const mint of mints) {
    const hit = memoryGet(`icon/${mint}`)
    if (hit) icons[mint] = hit.body || null
    else missing.push(mint)
  }

  if (missing.length) {
    const apiKey = env.JUPITER_API_KEY
    const headers: Record<string, string> = { accept: 'application/json' }
    if (apiKey) headers['x-api-key'] = apiKey
    let found = new Map<string, string | null>()
    let answered = false
    try {
      const upstream = await fetch(`${apiKey ? KEYED_SEARCH : LITE_SEARCH}?query=${missing.join(',')}`, {
        headers,
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      })
      if (upstream.ok) {
        const list = (await upstream.json()) as JupiterToken[]
        found = new Map(
          (Array.isArray(list) ? list : [])
            .filter((token) => typeof token.id === 'string')
            .map((token) => [token.id as string, usableIcon(token.icon)]),
        )
        answered = true
      }
    } catch {
      // An unreachable list is not cached: the next request asks again.
    }
    for (const mint of missing) {
      const icon = found.get(mint) ?? null
      icons[mint] = icon
      if (answered) memorySet(`icon/${mint}`, icon ?? '', 200, icon ? FOUND_TTL_SECONDS : MISSING_TTL_SECONDS)
    }
  }

  return dataResponse(JSON.stringify({ icons }), 200, 600, 'Jupiter', missing.length ? 'MISS' : 'HIT-MEMORY')
}
