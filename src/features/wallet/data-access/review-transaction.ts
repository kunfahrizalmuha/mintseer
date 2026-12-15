import { getBase64Encoder, getCompiledTransactionMessageDecoder, getTransactionDecoder } from '@solana/kit'

// Before a wallet on this phone signs for a website, Mintseer runs the transaction on Solana without sending it
// (simulateTransaction) and reads what would happen to that wallet: its SOL, its tokens, and whether any of its token
// accounts would be handed to someone else. A wallet app shows the same kind of preview.

type Rpc = (method: string, params: unknown[]) => Promise<unknown>

const KNOWN: Record<string, string> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC',
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'USDT',
}

export type Review = {
  fails: string | null
  handedOver: number // token accounts of the wallet whose owner would change
  sol: number // change in SOL, all transactions together
  tokens: { change: number; mint: string; name: string }[]
  tokensUnknown: boolean // the RPC did not say how tokens would change
}

type TokenBalance = {
  accountIndex: number
  mint: string
  owner?: string
  uiTokenAmount: { amount: string; decimals: number }
}
type Simulated = {
  err: unknown
  loadedAddresses?: { readonly: string[]; writable: string[] } | null
  postBalances?: number[] | null
  postTokenBalances?: TokenBalance[] | null
  preBalances?: number[] | null
  preTokenBalances?: TokenBalance[] | null
}

const short = (a: string) => `${a.slice(0, 4)}...${a.slice(-4)}`

function errorText(err: unknown): string {
  const text = typeof err === 'string' ? err : JSON.stringify(err)
  return text.length > 120 ? `${text.slice(0, 117)}...` : text
}

// The transaction's accounts in the order the balances use: its own list, then those loaded from lookup tables.
function accountKeys(transactionBase64: string, loaded: Simulated['loadedAddresses']): string[] {
  const tx = getTransactionDecoder().decode(getBase64Encoder().encode(transactionBase64))
  const message = getCompiledTransactionMessageDecoder().decode(tx.messageBytes)
  return [...message.staticAccounts, ...(loaded?.writable ?? []), ...(loaded?.readonly ?? [])]
}

export async function reviewTransactions(rpc: Rpc, transactionsBase64: string[], owner: string): Promise<Review> {
  const review: Review = { fails: null, handedOver: 0, sol: 0, tokens: [], tokensUnknown: false }
  const change = new Map<string, { decimals: number; raw: bigint }>()
  for (const tx of transactionsBase64) {
    const { value } = (await rpc('simulateTransaction', [
      tx,
      {
        accounts: { addresses: [owner], encoding: 'base64' },
        commitment: 'confirmed',
        encoding: 'base64',
        replaceRecentBlockhash: true,
        sigVerify: false,
      },
    ])) as { value: Simulated & { accounts?: ({ lamports: number } | null)[] | null } }
    if (value.err) {
      review.fails = errorText(value.err)
      continue
    }
    const keys = accountKeys(tx, value.loadedAddresses)
    const at = keys.indexOf(owner)
    if (at >= 0 && value.preBalances && value.postBalances) {
      review.sol += (value.postBalances[at] - value.preBalances[at]) / 1e9
    } else if (at >= 0 && value.accounts?.[0]) {
      const before = (await rpc('getBalance', [owner, { commitment: 'confirmed' }])) as { value: number }
      review.sol += (value.accounts[0].lamports - before.value) / 1e9
    }
    if (!value.preTokenBalances || !value.postTokenBalances) {
      review.tokensUnknown = true
      continue
    }
    const before = new Map(value.preTokenBalances.map((b) => [b.accountIndex, b]))
    const after = new Map(value.postTokenBalances.map((b) => [b.accountIndex, b]))
    for (const index of new Set([...before.keys(), ...after.keys()])) {
      const pre = before.get(index)
      const post = after.get(index)
      const wasMine = pre?.owner === owner
      const isMine = post?.owner === owner
      if (!wasMine && !isMine) continue
      if (wasMine && post && !isMine) review.handedOver += 1
      const mint = (pre ?? post)!.mint
      const decimals = (pre ?? post)!.uiTokenAmount.decimals
      const delta = BigInt(isMine ? post!.uiTokenAmount.amount : 0) - BigInt(wasMine ? pre!.uiTokenAmount.amount : 0)
      const sum = change.get(mint)
      change.set(mint, { decimals, raw: (sum?.raw ?? 0n) + delta })
    }
  }
  for (const [mint, { decimals, raw }] of change) {
    if (raw === 0n) continue
    review.tokens.push({ change: Number(raw) / 10 ** decimals, mint, name: KNOWN[mint] ?? `token ${short(mint)}` })
  }
  return review
}

const signed = (n: number, digits: number) =>
  `${n > 0 ? '+' : '-'}${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: digits })}`

// The review in plain lines, and whether it should be shown as a warning.
export function describeReview(review: Review, label: string): { body: string; risky: boolean } {
  const lines: string[] = []
  let risky = false
  if (review.fails) {
    risky = true
    lines.push(`Solana says this would fail right now (${review.fails}). It could still cost a small fee.`)
  }
  if (review.handedOver) {
    risky = true
    lines.push(
      `Warning: ${review.handedOver === 1 ? 'a token account' : `${review.handedOver} token accounts`} of ${label} would be handed to another wallet, with everything in it. Sites that steal use this trick.`,
    )
  }
  if (Math.abs(review.sol) >= 0.000001) lines.push(`SOL: ${signed(review.sol, 6)}`)
  for (const t of review.tokens) lines.push(`${t.name}: ${signed(t.change, 6)}`)
  // Something leaves and nothing comes back (beyond the network fee): shown as a warning.
  const leaves = review.sol < -0.01 || review.tokens.some((t) => t.change < 0)
  const arrives = review.sol > 0 || review.tokens.some((t) => t.change > 0)
  if (leaves && !arrives) risky = true
  if (review.tokensUnknown) {
    risky = true
    lines.push('Token changes could not be read on this network.')
  }
  if (
    !review.fails &&
    !review.handedOver &&
    !review.tokensUnknown &&
    Math.abs(review.sol) < 0.000001 &&
    !review.tokens.length
  ) {
    lines.push('No change to your SOL or token balances.')
  }
  lines.push('Approve only if you started this on the site.')
  return { body: `What this does to ${label}, if Solana ran it now:\n\n${lines.join('\n')}`, risky }
}

// A message as readable text, or null when it is binary data. Strict UTF-8 without TextDecoder (not in every
// React Native engine): decodeURIComponent throws on any invalid byte sequence.
export function messageText(bytes: Uint8Array): string | null {
  try {
    let encoded = ''
    for (const b of bytes) encoded += `%${b.toString(16).padStart(2, '0')}`
    const text = decodeURIComponent(encoded)
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i)
      if ((code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127) return null
    }
    return text
  } catch {
    return null
  }
}

// A "message" that is really a Solana transaction is a known way to trick a wallet into approving a transfer.
export function isHiddenTransaction(bytes: Uint8Array): boolean {
  try {
    const [, offset] = getCompiledTransactionMessageDecoder().read(bytes, 0)
    return offset === bytes.length
  } catch {
    return false
  }
}
