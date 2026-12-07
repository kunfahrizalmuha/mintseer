import { PUBLIC_RPC, solanaRpc } from '@/features/api/solana-rpc'

// Reads the token's mint account straight from Solana. This is the source of truth for mint and freeze
// authority and for Token-2022 extensions; the CoinGecko flags are only a cross-check.

const DEFAULT_RPC_URL = PUBLIC_RPC.mainnet
const SPL_TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
const TIMEOUT_MS = 10_000

export type MintExtensionFinding = {
  kind:
    | 'permanent_delegate'
    | 'default_frozen'
    | 'non_transferable'
    | 'paused'
    | 'pausable'
    | 'transfer_fee'
    | 'transfer_hook'
  severity: 'fail' | 'warn'
  feeBps?: number
}

export type MintAccount = {
  program: 'spl-token' | 'token-2022' | 'other'
  mintAuthority: string | null
  freezeAuthority: string | null
  decimals: number | null
  supply: string | null
  findings: MintExtensionFinding[]
}

type ParsedExtension = { extension: string; state?: Record<string, unknown> }

function feeBps(state: Record<string, unknown> | undefined): number {
  const read = (key: string) => {
    const fee = state?.[key] as { transferFeeBasisPoints?: number } | undefined
    return typeof fee?.transferFeeBasisPoints === 'number' ? fee.transferFeeBasisPoints : 0
  }
  return Math.max(read('newerTransferFee'), read('olderTransferFee'))
}

export function readExtensions(extensions: ParsedExtension[] | undefined): MintExtensionFinding[] {
  const findings: MintExtensionFinding[] = []
  for (const { extension, state } of extensions ?? []) {
    switch (extension) {
      case 'permanentDelegate':
        if (state?.delegate) findings.push({ kind: 'permanent_delegate', severity: 'fail' })
        break
      case 'defaultAccountState':
        if (state?.accountState === 'frozen') findings.push({ kind: 'default_frozen', severity: 'fail' })
        break
      case 'nonTransferable':
        findings.push({ kind: 'non_transferable', severity: 'fail' })
        break
      case 'pausableConfig':
        if (state?.paused === true) findings.push({ kind: 'paused', severity: 'fail' })
        else if (state?.authority) findings.push({ kind: 'pausable', severity: 'warn' })
        break
      case 'transferFeeConfig': {
        const bps = feeBps(state)
        if (bps >= 500) findings.push({ kind: 'transfer_fee', severity: 'fail', feeBps: bps })
        else if (bps > 0) findings.push({ kind: 'transfer_fee', severity: 'warn', feeBps: bps })
        break
      }
      case 'transferHook':
        if (state?.programId) findings.push({ kind: 'transfer_hook', severity: 'warn' })
        break
    }
  }
  return findings
}

export async function readMintAccount(mint: string, rpcUrl = DEFAULT_RPC_URL): Promise<MintAccount | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const result = await solanaRpc<{
      value: {
        owner: string
        data: { parsed?: { type?: string; info?: Record<string, unknown> } } | unknown[]
      } | null
    }>('getAccountInfo', [mint, { commitment: 'confirmed', encoding: 'jsonParsed' }], {
      signal: controller.signal,
      url: rpcUrl,
    })
    const value = result?.value
    if (!value || Array.isArray(value.data)) return null
    const parsed = value.data.parsed
    if (parsed?.type !== 'mint' || !parsed.info) return null
    const info = parsed.info
    return {
      decimals: typeof info.decimals === 'number' ? info.decimals : null,
      findings: readExtensions(info.extensions as ParsedExtension[] | undefined),
      freezeAuthority: typeof info.freezeAuthority === 'string' ? info.freezeAuthority : null,
      mintAuthority: typeof info.mintAuthority === 'string' ? info.mintAuthority : null,
      program:
        value.owner === SPL_TOKEN_PROGRAM ? 'spl-token' : value.owner === TOKEN_2022_PROGRAM ? 'token-2022' : 'other',
      supply: typeof info.supply === 'string' ? info.supply : null,
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
