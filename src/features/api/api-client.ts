import { createMMKV } from 'react-native-mmkv'

// Every network call to the Mintseer proxy goes through here. The proxy holds the API keys, so the app never does.
//
// The same proxy runs on two hosts: Cloudflare (workers.dev) and Vercel. Some mobile networks block one of them,
// so the app checks which host answers, keeps using it, and switches when it stops answering.

const DEFAULT_TIMEOUT_MS = 15_000
const HEALTH_TIMEOUT_MS = 5_000
const STORE_KEY = 'api-host'

export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

function clean(url: string | undefined): string | null {
  return url ? url.trim().replace(/\/+$/, '') || null : null
}

const HOSTS = [clean(process.env.EXPO_PUBLIC_API_URL), clean(process.env.EXPO_PUBLIC_API_URL_BACKUP)].filter(
  (url): url is string => Boolean(url),
)

const storage = createMMKV({ id: 'mintseer-api' })
let active: string | null = (() => {
  const saved = storage.getString(STORE_KEY)
  return saved && HOSTS.includes(saved) ? saved : null
})()
let choosing: Promise<string> | null = null

function selectHost(host: string) {
  active = host
  storage.set(STORE_KEY, host)
}

async function answers(host: string): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS)
  try {
    const response = await fetch(`${host}/health`, { signal: controller.signal })
    const body = (await response.json()) as { ok?: boolean }
    if (!body.ok) throw new Error('unhealthy')
    return host
  } finally {
    clearTimeout(timer)
  }
}

// The first promise that succeeds; fails only when all of them fail.
function firstSuccess<T>(promises: Promise<T>[]): Promise<T> {
  return new Promise((resolve, reject) => {
    let failed = 0
    for (const promise of promises) {
      promise.then(resolve, () => {
        failed += 1
        if (failed === promises.length) reject(new Error('all failed'))
      })
    }
  })
}

// Asks every host at once and keeps the first one that answers.
async function chooseHost(skip?: string): Promise<string> {
  const candidates = HOSTS.filter((host) => host !== skip)
  if (!candidates.length) throw new ApiError('not_configured', 0, 'The app is missing its server address.')
  try {
    const host = await firstSuccess(candidates.map(answers))
    selectHost(host)
    return host
  } catch {
    throw new ApiError(
      'network',
      0,
      'Could not reach the Mintseer server. Check your internet connection, or try WiFi.',
    )
  }
}

async function currentHost(): Promise<string> {
  if (active) return active
  if (!choosing) choosing = chooseHost().finally(() => (choosing = null))
  return choosing
}

// After a failure on one host, the other is tried once before the error reaches the screen.
async function nextHost(failed: string): Promise<string | null> {
  if (active === failed) active = null
  if (HOSTS.length < 2) return null
  try {
    return await chooseHost(failed)
  } catch {
    return null
  }
}

export function getApiUrl(): string {
  const host = active ?? HOSTS[0]
  if (!host) {
    throw new ApiError('not_configured', 0, 'The app is missing its server address. Set EXPO_PUBLIC_API_URL.')
  }
  return host
}

type QueryValue = string | number | boolean | undefined

function buildQuery(params: Record<string, QueryValue>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

function messageFor(status: number, code: string): string {
  if (status === 429 || code === 'rate_limited') return 'Too many checks in one minute. Wait a moment, then try again.'
  if (status === 503) return 'The market data service is busy. Try again in a few seconds.'
  if (status === 404) return 'Nothing was found for this address.'
  if (status >= 500) return 'The market data service is not answering right now. Try again shortly.'
  return 'The request could not be completed.'
}

type Attempt = { response: Response } | { failure: 'timeout' | 'network' | 'aborted'; error?: unknown }

async function attempt(url: string, init: RequestInit, timeoutMs: number, outer?: AbortSignal): Promise<Attempt> {
  // React Native lacks AbortSignal.timeout and AbortSignal.any, so the timeout is wired by hand.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onOuterAbort = () => controller.abort()
  outer?.addEventListener('abort', onOuterAbort)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    // A network that intercepts the host answers with its own page instead of the proxy's JSON.
    if (!(response.headers.get('content-type') ?? '').includes('application/json')) return { failure: 'network' }
    return { response }
  } catch (error) {
    if (outer?.aborted) return { error, failure: 'aborted' }
    return { failure: controller.signal.aborted ? 'timeout' : 'network' }
  } finally {
    clearTimeout(timer)
    outer?.removeEventListener('abort', onOuterAbort)
  }
}

// Sends the request to the working host, and once more to the other host if the first cannot be reached.
// Exported for Solana RPC, which falls back to the proxy when the phone cannot reach the RPC hosts itself.
export async function apiFetch(path: string, init: RequestInit, timeoutMs: number, outer?: AbortSignal): Promise<Response> {
  let host = await currentHost()
  let result = await attempt(`${host}${path}`, init, timeoutMs, outer)
  if ('failure' in result && result.failure !== 'aborted') {
    const other = await nextHost(host)
    if (other) {
      host = other
      result = await attempt(`${host}${path}`, init, timeoutMs, outer)
    }
  }
  if ('response' in result) return result.response
  if (result.failure === 'aborted') throw result.error
  if (result.failure === 'timeout') {
    throw new ApiError('timeout', 0, 'The server took too long to answer. Check your connection and try again.')
  }
  throw new ApiError('network', 0, 'Could not reach the Mintseer server. Check your internet connection, or try WiFi.')
}

// POST with a JSON body. Used only for building swap transactions; errors carry the server's error code.
export async function apiPost<T>(path: string, body: unknown, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<T> {
  const response = await apiFetch(
    path,
    { body: JSON.stringify(body), headers: { 'content-type': 'application/json' }, method: 'POST' },
    timeoutMs,
  )
  const json = (await response.json().catch(() => ({}))) as T & { error?: unknown }
  if (!response.ok) {
    const code = typeof json.error === 'string' ? json.error : `http_${response.status}`
    throw new ApiError(code, response.status, messageFor(response.status, code))
  }
  return json
}

// Returns the parsed body for 200, and `null` for 404 when `allowNotFound` is set.
export async function apiGet<T>(
  path: string,
  params: Record<string, QueryValue> = {},
  options: { allowNotFound?: boolean; allowStatuses?: number[]; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<T | null> {
  const response = await apiFetch(`${path}${buildQuery(params)}`, {}, options.timeoutMs ?? DEFAULT_TIMEOUT_MS, options.signal)

  if (response.status === 200) return (await response.json()) as T
  if (response.status === 404 && options.allowNotFound) return null
  if (options.allowStatuses?.includes(response.status)) return (await response.json()) as T

  let code = `http_${response.status}`
  try {
    const body = (await response.json()) as { error?: unknown }
    if (typeof body.error === 'string') code = body.error
  } catch {
    // Keep the status-based code.
  }
  throw new ApiError(code, response.status, messageFor(response.status, code))
}
