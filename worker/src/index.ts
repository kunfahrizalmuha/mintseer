import { proxyCoingecko } from './coingecko'
import { errorResponse, rateKey } from './http'
import { appLatestResponse } from './app-version'
import { proxyTokenIcons } from './icons'
import { proxyJupiterQuote, proxyJupiterSwap } from './jupiter'
import { proxySolanaRpc } from './rpc'

const CG_PREFIX = '/v1/cg/'
const JUP_QUOTE_PATH = '/v1/jup/quote'
const JUP_SWAP_PATH = '/v1/jup/swap'
const ICONS_PATH = '/v1/icons'
const APP_LATEST_PATH = '/v1/app/latest'
const RPC_PATH = '/v1/rpc'

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/health' && request.method === 'GET') {
      return new Response(JSON.stringify({ ok: true, service: 'mintseer-proxy' }), {
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      })
    }

    // The newest app version, for the in-app update notice. Static and cheap, so it skips the rate limiter.
    if (url.pathname === APP_LATEST_PATH && request.method === 'GET') {
      return appLatestResponse(env as unknown as { APP_LATEST_JSON?: string })
    }

    const isCoingecko = url.pathname.startsWith(CG_PREFIX)
    const isQuote = url.pathname === JUP_QUOTE_PATH
    const isSwap = url.pathname === JUP_SWAP_PATH
    const isIcons = url.pathname === ICONS_PATH
    const isRpc = url.pathname === RPC_PATH
    if (!isCoingecko && !isQuote && !isSwap && !isIcons && !isRpc) return errorResponse(404, 'not_found')

    // Only the swap builder and Solana RPC take a body; everything else is read-only.
    const allowed = isSwap || isRpc ? 'POST' : 'GET'
    if (request.method !== allowed) return errorResponse(405, 'method_not_allowed', { allow: allowed })

    const clientIp = request.headers.get('cf-connecting-ip') ?? 'unknown'
    const { success } = await env.RATE_LIMITER.limit({ key: rateKey(clientIp) })
    if (!success) return errorResponse(429, 'rate_limited', { 'retry-after': '60' })

    if (isRpc) return proxySolanaRpc(request, url.searchParams, env as unknown as { SOLANA_RPC_URL?: string })
    if (isSwap) return proxyJupiterSwap(request, env)
    if (isQuote) return proxyJupiterQuote(url.searchParams, env)
    if (isIcons) return proxyTokenIcons(url.searchParams, env)
    return proxyCoingecko(url.pathname.slice(CG_PREFIX.length), url.searchParams, env, ctx)
  },
} satisfies ExportedHandler<Env>
