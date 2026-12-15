// Stand-ins for the Workers bindings, shared by the Node (server.ts) and Vercel Edge (vercel-edge.ts) builds.

const LIMIT = 120
const WINDOW_MS = 60_000
const buckets = new Map<string, { count: number; resetAt: number }>()

// Per-IP rate limit, the stand-in for the Workers Rate Limiting binding. Per instance, so it is a soft limit.
const rateLimiter = {
  async limit({ key }: { key: string }) {
    const now = Date.now()
    const bucket = buckets.get(key)
    if (!bucket || bucket.resetAt <= now) {
      if (buckets.size > 5000) {
        for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k)
      }
      buckets.set(key, { count: 1, resetAt: now + WINDOW_MS })
      return { success: true }
    }
    bucket.count += 1
    return { success: bucket.count <= LIMIT }
  },
}

export function makeEnv(vars: Record<string, string | undefined>): Env {
  return {
    APP_LATEST_JSON: vars.APP_LATEST_JSON,
    COINGECKO_API_KEY: vars.COINGECKO_API_KEY ?? '',
    JUPITER_API_KEY: vars.JUPITER_API_KEY,
    MOONPAY_PUBLISHABLE_KEY: vars.MOONPAY_PUBLISHABLE_KEY,
    MOONPAY_SECRET_KEY: vars.MOONPAY_SECRET_KEY,
    RAMP_HOST_API_KEY: vars.RAMP_HOST_API_KEY,
    SOLANA_RPC_URL: vars.SOLANA_RPC_URL,
    RATE_LIMITER: rateLimiter,
  } as unknown as Env
}

export const ctx = {
  passThroughOnException() {},
  waitUntil(promise: Promise<unknown>) {
    promise.catch(() => undefined)
  },
} as unknown as ExecutionContext

// The host's edge appends the caller's address last; a client can only prepend fake ones.
export function clientIp(realIp: string | null | undefined, forwarded: string | null | undefined, fallback = 'unknown') {
  if (realIp) return realIp
  const list = (forwarded ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return list.pop() ?? fallback
}
