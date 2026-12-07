import { address, getAddressEncoder, getProgramDerivedAddress } from '@solana/kit'
import { useEffect, useSyncExternalStore } from 'react'
import { createMMKV } from 'react-native-mmkv'

import { apiGet } from '@/features/api/api-client'
import { solanaRpc } from '@/features/api/solana-rpc'

// Logos for tokens CoinGecko has no image for yet. Every TokenLogo that lacks a picture asks here; requests
// made within one frame are batched into a single proxy call (Jupiter's token list), and anything still
// missing is read from the token's own metadata on Solana. Answers are kept on the phone.

const METADATA_PROGRAM = address('metaqbxxUERRq3dqMcAr6rXCBSy9i7nZr3nQB1LJ1bL')
const BATCH_DELAY_MS = 60
const MAX_BATCH = 40
const MISSING_RETRY_MS = 6 * 60 * 60 * 1000
const FETCH_TIMEOUT_MS = 6_000
const PARALLEL_METADATA = 6

type Entry = { i: string | null; t: number }

// Some image hosts sit behind a bot check that turns away the default Android image client.
export const IMAGE_HEADERS = { 'User-Agent': 'Mozilla/5.0 (Linux; Android) Mintseer/1.0' }

const storage = createMMKV({ id: 'mintseer-icons' })
const memory = new Map<string, Entry>()
const pending = new Set<string>()
const inflight = new Set<string>()
const listeners = new Map<string, Set<() => void>>()
let timer: ReturnType<typeof setTimeout> | null = null

function read(mint: string): Entry | undefined {
  const known = memory.get(mint)
  if (known) return known
  try {
    const raw = storage.getString(mint)
    if (!raw) return undefined
    const entry = JSON.parse(raw) as Entry
    memory.set(mint, entry)
    return entry
  } catch {
    return undefined
  }
}

function write(mint: string, icon: string | null, persist = true) {
  // A miss that was not confirmed (the proxy was unreachable) is kept in memory only and retried soon.
  const entry = { i: icon, t: persist ? Date.now() : Date.now() - MISSING_RETRY_MS + 2 * 60 * 1000 }
  memory.set(mint, entry)
  if (persist) storage.set(mint, JSON.stringify(entry))
  listeners.get(mint)?.forEach((listener) => listener())
}

function needsLookup(mint: string): boolean {
  if (inflight.has(mint) || pending.has(mint)) return false
  const entry = read(mint)
  return !entry || (!entry.i && Date.now() - entry.t > MISSING_RETRY_MS)
}

// Public IPFS gateways that shut down are swapped for one that still answers.
export function normalizeImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  let url = raw.trim()
  if (url.startsWith('ipfs://')) url = `https://ipfs.io/ipfs/${url.slice(7).replace(/^ipfs\//, '')}`
  url = url.replace(/^https?:\/\/(cf-ipfs\.com|cloudflare-ipfs\.com|gateway\.ipfs\.io)\/ipfs\//, 'https://ipfs.io/ipfs/')
  if (url.startsWith('http://')) url = `https://${url.slice(7)}`
  if (!/^https:\/\/\S+$/.test(url) || url.length > 800 || /\.svg(\?|$)/i.test(url)) return null
  return url
}

async function timedFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timeout)
  }
}

async function rpc<T>(method: string, params: unknown[]): Promise<T | null> {
  try {
    return await solanaRpc<T>(method, params, { network: 'mainnet' })
  } catch {
    return null
  }
}

function readBorshString(bytes: Uint8Array, offset: number): [string, number] {
  const length = bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)
  if (length < 0 || length > 400 || offset + 4 + length > bytes.length) return ['', bytes.length]
  const text = String.fromCharCode(...bytes.slice(offset + 4, offset + 4 + length))
  return [text.replace(/\0/g, '').trim(), offset + 4 + length]
}

// Metaplex metadata layout: key (1), update authority (32), mint (32), then name, symbol and uri strings.
function metaplexUri(base64: string): string | null {
  try {
    const binary = atob(base64)
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    let offset = 65
    ;[, offset] = readBorshString(bytes, offset)
    ;[, offset] = readBorshString(bytes, offset)
    const [uri] = readBorshString(bytes, offset)
    return uri || null
  } catch {
    return null
  }
}

type ParsedMint = { data?: { parsed?: { info?: { extensions?: { extension: string; state?: { uri?: string } }[] } } } }

async function metadataUris(mints: string[]): Promise<Map<string, string>> {
  const uris = new Map<string, string>()
  const encoder = getAddressEncoder()
  const pdas = await Promise.all(
    mints.map(async (mint) => {
      try {
        const [pda] = await getProgramDerivedAddress({
          programAddress: METADATA_PROGRAM,
          seeds: ['metadata', encoder.encode(METADATA_PROGRAM), encoder.encode(address(mint))],
        })
        return pda as string
      } catch {
        return null
      }
    }),
  )
  const [parsedMints, metadataAccounts] = await Promise.all([
    rpc<{ value: (ParsedMint | null)[] }>('getMultipleAccounts', [mints, { encoding: 'jsonParsed' }]),
    rpc<{ value: ({ data: [string, string] } | null)[] }>('getMultipleAccounts', [
      pdas.filter(Boolean),
      { encoding: 'base64' },
    ]),
  ])
  // Token-2022 tokens can carry their metadata inside the mint itself.
  parsedMints?.value.forEach((account, index) => {
    const uri = account?.data?.parsed?.info?.extensions?.find((e) => e.extension === 'tokenMetadata')?.state?.uri
    if (uri) uris.set(mints[index], uri)
  })
  const withPda = mints.filter((_, index) => pdas[index])
  metadataAccounts?.value.forEach((account, index) => {
    const mint = withPda[index]
    if (!account || uris.has(mint)) return
    const uri = metaplexUri(account.data[0])
    if (uri) uris.set(mint, uri)
  })
  return uris
}

async function imageFromMetadataUri(uri: string): Promise<string | null> {
  const url = normalizeImageUrl(uri)
  if (!url) return null
  try {
    const response = await timedFetch(url)
    if (!response.ok) return null
    // A few tokens point their metadata straight at the picture.
    if ((response.headers.get('content-type') ?? '').startsWith('image/')) return url
    const json = (await response.json()) as { image?: unknown; image_uri?: unknown }
    return normalizeImageUrl(json.image ?? json.image_uri)
  } catch {
    return null
  }
}

async function onchainIcons(mints: string[]): Promise<Map<string, string>> {
  const icons = new Map<string, string>()
  const uris = [...(await metadataUris(mints))]
  for (let start = 0; start < uris.length; start += PARALLEL_METADATA) {
    await Promise.all(
      uris.slice(start, start + PARALLEL_METADATA).map(async ([mint, uri]) => {
        const icon = await imageFromMetadataUri(uri)
        if (icon) icons.set(mint, icon)
      }),
    )
  }
  return icons
}

async function flush() {
  timer = null
  const batch = [...pending].slice(0, MAX_BATCH)
  batch.forEach((mint) => {
    pending.delete(mint)
    inflight.add(mint)
  })
  try {
    const listed = await apiGet<{ icons: Record<string, string | null> }>('/v1/icons', { mints: batch.join(',') })
      .then((r) => r?.icons ?? {})
      .catch(() => null)
    const missing = batch.filter((mint) => !normalizeImageUrl(listed?.[mint]))
    const onchain = missing.length ? await onchainIcons(missing) : new Map<string, string>()
    for (const mint of batch) {
      const icon = normalizeImageUrl(listed?.[mint]) ?? onchain.get(mint) ?? null
      write(mint, icon, Boolean(icon || listed))
    }
  } catch {
    batch.forEach((mint) => write(mint, null, false))
  } finally {
    batch.forEach((mint) => inflight.delete(mint))
    if (pending.size) schedule()
  }
}

function schedule() {
  if (!timer) timer = setTimeout(() => void flush(), BATCH_DELAY_MS)
}

function requestIcon(mint: string) {
  if (!needsLookup(mint)) return
  pending.add(mint)
  schedule()
}

function subscribe(mint: string, listener: () => void) {
  let set = listeners.get(mint)
  if (!set) listeners.set(mint, (set = new Set()))
  set.add(listener)
  return () => {
    set.delete(listener)
  }
}

const SOL_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

// undefined: still looking. null: no logo anywhere. string: the logo URL.
export function useTokenIcon(mint: string | null | undefined, enabled: boolean): string | null | undefined {
  const key = enabled && mint && SOL_ADDRESS.test(mint) ? mint : null
  const icon = useSyncExternalStore(
    (listener) => (key ? subscribe(key, listener) : () => undefined),
    () => (key ? read(key)?.i : null),
  )
  useEffect(() => {
    if (key) requestIcon(key)
  }, [key])
  return key ? icon : null
}
