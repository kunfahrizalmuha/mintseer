// One place that turns any error into a sentence a person can act on. Wallet apps, the Android wallet bridge,
// the Solana network, Hermes and fetch all throw their own technical text ("-32603/Error while processing...",
// "java.util.concurrent.CancellationException", "JSON Parse error: Unexpected character"); none of it should
// reach the screen as is.

export type ErrorKind =
  | 'cancelled' // the person closed the wallet or pressed Back: nothing happened, nothing to fix
  | 'declined' // the person pressed Decline in the wallet
  | 'wallet-auth' // the wallet no longer accepts Mintseer's saved connection
  | 'wallet' // the wallet app failed or closed
  | 'no-wallet' // no wallet app on the phone
  | 'network' // the phone could not reach a server
  | 'server' // a server answered with something unreadable
  | 'chain' // the Solana network refused
  | 'plain' // already a sentence written for people
  | 'unknown'

export type FriendlyError = { kind: ErrorKind; message: string; code?: string }

// Wallet protocol codes from the Mobile Wallet Adapter specification, plus JSON-RPC codes wallets use.
const WALLET_CODES: Record<string, FriendlyError> = {
  '-1': {
    kind: 'wallet-auth',
    message: 'Your wallet app asked Mintseer to connect again. Tap the button once more and approve the connection.',
  },
  '-100': {
    kind: 'wallet',
    message: 'Your wallet app could not verify Mintseer. Update the wallet app, then try again.',
  },
  '-2': {
    kind: 'wallet',
    message: 'Your wallet app could not read this request. Start again, and get a fresh quote if it is a swap.',
  },
  '-3': { kind: 'declined', message: 'You declined in your wallet app. Nothing was signed or sent.' },
  '-32601': {
    kind: 'wallet',
    message: 'Your wallet app does not support this request. Update it, or connect another wallet.',
  },
  '-4': {
    kind: 'wallet',
    message: 'Your wallet app signed but could not send it. Nothing left your wallet. Try again in a moment.',
  },
  '-5': { kind: 'wallet', message: 'Your wallet app cannot sign this many items at once.' },
  '-6': { kind: 'wallet', message: 'Your wallet app cannot sign this many items at once.' },
}

const WALLET_FAILED: FriendlyError = {
  kind: 'wallet',
  message: 'Your wallet app ran into a problem and nothing was signed. Open the wallet app once, then try again.',
}
const CANCELLED: FriendlyError = {
  kind: 'cancelled',
  message: 'The wallet closed before you approved. Nothing was signed or sent.',
}
const WALLET_CLOSED: FriendlyError = {
  kind: 'wallet',
  message: 'The wallet app closed before it answered. Nothing was signed. Open your wallet app, then try again.',
}
const WALLET_SLOW: FriendlyError = {
  kind: 'wallet',
  message: 'Your wallet app took too long to answer. Try again and approve within a minute.',
}
const NO_WALLET: FriendlyError = {
  kind: 'no-wallet',
  message: 'No wallet app on this phone yet. Install one, create your wallet, then connect.',
}
const OFFLINE: FriendlyError = {
  kind: 'network',
  message: 'Could not reach the network. Check your internet connection, or try WiFi, then try again.',
}
const UNREADABLE: FriendlyError = {
  kind: 'server',
  message: 'A server sent an answer Mintseer could not read. Try again in a moment.',
}
const CHAIN: FriendlyError = {
  kind: 'chain',
  message: 'The Solana network refused the request. Try again in a moment.',
}

function textOf(error: unknown): string {
  if (error instanceof Error) return error.message ?? ''
  if (typeof error === 'string') return error
  if (error && typeof error === 'object' && 'message' in error) return String((error as { message: unknown }).message)
  return ''
}

function codeOf(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null | undefined)?.code
  if (typeof code === 'number') return String(code)
  if (typeof code === 'string' && code) return code
  return undefined
}

// Text that only makes sense to a developer: stack frames, Java classes, JS engine messages, raw codes.
const TECHNICAL =
  /java\.|kotlin\.|Exception|\bat [\w$.]+\(|undefined is not|null is not|is not a function|Cannot read propert|\[object |TypeError|ReferenceError|SyntaxError|RangeError|^-?\d+\/|Solana error #|npx @solana|^\w+Error:|0x[0-9a-f]{8,}/i

export function describeError(error: unknown, fallback = 'Something went wrong. Try again.'): FriendlyError {
  if (error === null || error === undefined) return { kind: 'unknown', message: fallback }
  const name = (error as { name?: unknown }).name
  const code = codeOf(error)
  const text = textOf(error)

  // Errors Mintseer wrote itself (API, Solana RPC and token lookups) already read as plain sentences.
  if (name === 'ApiError' || name === 'RpcError' || name === 'PlainError' || name === 'TokenNotFoundError') {
    return { code, kind: name === 'ApiError' && code === 'network' ? 'network' : 'plain', message: text || fallback }
  }

  // The wallet answered with a protocol error code.
  const walletCode = code && /^-?\d+$/.test(code) ? code : /^(-?\d+)\//.exec(text)?.[1]
  if (walletCode && (name === 'SolanaMobileWalletAdapterProtocolError' || /^-?\d+\//.test(text))) {
    return { code: walletCode, ...(WALLET_CODES[walletCode] ?? WALLET_FAILED) }
  }

  const all = `${code ?? ''} ${text}`
  if (code === 'ERROR_WALLET_NOT_FOUND' || /wallet.?not.?found|no installed wallet|found no installed|no wallet app|no activity found/i.test(all)) {
    return { code, ...NO_WALLET }
  }
  if (/CancellationException|association cancel|ERROR_ASSOCIATION_CANCELLED|cancelled by user|canceled by user/i.test(all)) {
    return { code, ...CANCELLED }
  }
  if (/timed out waiting|ERROR_SESSION_TIMEOUT/i.test(all)) return { code, ...WALLET_SLOW }
  if (
    /ERROR_SESSION_CLOSED|session dropped|dropped unexpectedly|without an active session|failed to end session|ERROR_ILLEGAL_TRANSPORT_STATE|unexpected message|local association|no current activity|ERROR_REFLECTOR|ERROR_ASSOCIATION_PORT/i.test(
      all,
    )
  ) {
    return { code, ...WALLET_CLOSED }
  }
  if (name === 'SolanaMobileWalletAdapterError' || name === 'SolanaMobileWalletAdapterProtocolError') {
    return { code, ...WALLET_FAILED }
  }

  if (/JSON Parse error|Unexpected (token|character|end of)|is not valid JSON|Unrecognized token/i.test(text)) {
    return { code, ...UNREADABLE }
  }
  if (/Network request failed|Failed to fetch|unable to resolve host|network error|ECONN|ENOTFOUND|socket|aborted|timeout/i.test(text)) {
    return { code, ...OFFLINE }
  }
  if (name === 'SolanaError' || /Solana error #|npx @solana/i.test(text)) return { code, ...CHAIN }

  if (!text.trim() || TECHNICAL.test(text)) return { code, kind: 'unknown', message: fallback }
  const clean = text.trim()
  return { code, kind: 'plain', message: clean.length > 220 ? `${clean.slice(0, 217).trimEnd()}...` : clean }
}

export function friendlyError(error: unknown, fallback?: string): string {
  return describeError(error, fallback).message
}

// For the activity log: the plain sentence, plus the raw code so a screenshot of the log still helps support.
export function errorForLog(error: unknown, fallback?: string): string {
  const { code, message } = describeError(error, fallback)
  const base = code && !/\s/.test(code) ? `${message} (code ${code})` : message
  // The network's own words (kept on RpcError) go to the log only, so a screenshot of it says what Solana answered.
  const detail = (error as { detail?: unknown } | null)?.detail
  return typeof detail === 'string' && detail && detail !== message ? `${base} Solana said: ${detail.slice(0, 200)}` : base
}

// An error whose text is already written for people (thrown by Mintseer's own checks).
export class PlainError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PlainError'
  }
}
