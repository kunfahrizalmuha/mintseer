const JSON_TYPE = 'application/json; charset=utf-8'

export function dataResponse(body: string, status: number, ttlSeconds: number, source: string, cacheState: string) {
  return new Response(body, {
    status,
    headers: {
      'content-type': JSON_TYPE,
      'cache-control': status === 200 ? `public, max-age=${ttlSeconds}` : 'no-store',
      'x-data-source': source,
      'x-mintseer-cache': cacheState,
    },
  })
}

// Rejects a request whose declared body is too large before any of it is read.
export function declaredTooLarge(request: Request, maxBytes: number): boolean {
  const declared = Number(request.headers.get('content-length') ?? '0')
  return Number.isFinite(declared) && declared > maxBytes
}

// Rate-limit key for a client address. An IPv6 user normally holds a whole /64, so the limit counts the /64:
// otherwise rotating through it would mean no limit at all.
export function rateKey(ip: string): string {
  if (!ip.includes(':')) return ip
  const [head, tail = ''] = ip.toLowerCase().split('::')
  const h = head ? head.split(':') : []
  const t = tail ? tail.split(':') : []
  const groups = ip.includes('::') ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':') + '::/64'
}

export function errorResponse(status: number, error: string, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'content-type': JSON_TYPE, 'cache-control': 'no-store', ...extraHeaders },
  })
}
