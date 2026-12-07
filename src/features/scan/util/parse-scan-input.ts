// Turns whatever the user pasted or the camera read into a Solana token address.
// Accepts a bare address, a Solana Pay URI (solana:<recipient>?spl-token=<mint>) and links from explorers,
// DEX screens and launchpads that carry the mint in their path or query.

const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const BASE58_IN_TEXT = /[1-9A-HJ-NP-Za-km-z]{32,44}/g

export type ParsedScanInput = { ok: true; mint: string } | { ok: false; reason: 'empty' | 'no_address' }

export function isSolanaAddress(value: string): boolean {
  return BASE58_ADDRESS.test(value)
}

export function parseScanInput(raw: string): ParsedScanInput {
  const text = raw.trim()
  if (!text) return { ok: false, reason: 'empty' }
  if (isSolanaAddress(text)) return { ok: true, mint: text }

  // Solana Pay: the token is the spl-token parameter, not the recipient.
  if (text.toLowerCase().startsWith('solana:')) {
    const query = text.split('?')[1] ?? ''
    const splToken = new URLSearchParams(query).get('spl-token')
    if (splToken && isSolanaAddress(splToken)) return { ok: true, mint: splToken }
  }

  try {
    const url = new URL(text)
    for (const key of ['outputMint', 'inputMint', 'token', 'mint', 'address', 'spl-token']) {
      const value = url.searchParams.get(key)
      if (value && isSolanaAddress(value)) return { ok: true, mint: value }
    }
    const segments = url.pathname.split('/').filter(Boolean).reverse()
    const fromPath = segments.find((segment) => isSolanaAddress(segment))
    if (fromPath) return { ok: true, mint: fromPath }
  } catch {
    // Not a URL. Fall through to a plain search in the text.
  }

  const matches = text.match(BASE58_IN_TEXT)
  const candidate = matches?.find((match) => isSolanaAddress(match))
  return candidate ? { ok: true, mint: candidate } : { ok: false, reason: 'no_address' }
}
