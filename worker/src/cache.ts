export type CachedEntry = { body: string; status: number; expiresAt: number }

// Per-isolate memory cache. Works on *.workers.dev, where the Cache API does not store anything.
const MEMORY_BUDGET_BYTES = 24 * 1024 * 1024
const MAX_ENTRY_BYTES = MEMORY_BUDGET_BYTES / 8
const memory = new Map<string, CachedEntry>()
let memoryBytes = 0

export function memoryGet(key: string): CachedEntry | undefined {
  const entry = memory.get(key)
  if (!entry) return undefined
  if (entry.expiresAt <= Date.now()) {
    memory.delete(key)
    memoryBytes -= entry.body.length
    return undefined
  }
  return entry
}

export function memorySet(key: string, body: string, status: number, ttlSeconds: number) {
  const existing = memory.get(key)
  if (existing) {
    memory.delete(key)
    memoryBytes -= existing.body.length
  }
  if (body.length > MAX_ENTRY_BYTES) return
  while (memoryBytes + body.length > MEMORY_BUDGET_BYTES && memory.size > 0) {
    const oldestKey = memory.keys().next().value as string
    memoryBytes -= memory.get(oldestKey)?.body.length ?? 0
    memory.delete(oldestKey)
  }
  memory.set(key, { body, status, expiresAt: Date.now() + ttlSeconds * 1000 })
  memoryBytes += body.length
}

// The Cache API only stores on custom domains. On *.workers.dev these calls are harmless no-ops, and on the
// Node build (Railway) there is no Cache API at all, so only the memory cache is used.
const edge = typeof caches !== 'undefined' ? caches.default : null

export async function edgeGet(key: string): Promise<string | undefined> {
  if (!edge) return undefined
  const hit = await edge.match(key)
  return hit ? hit.text() : undefined
}

export function edgePut(ctx: ExecutionContext, key: string, body: string, ttlSeconds: number) {
  if (!edge) return
  const response = new Response(body, {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${ttlSeconds}` },
  })
  ctx.waitUntil(edge.put(key, response))
}
