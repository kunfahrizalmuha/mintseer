import { isAddress, isOffCurveAddress } from '@solana/kit'

export type AuthorityHolder = 'wallet' | 'program' | null

// An ordinary wallet key lies on the ed25519 curve; a program-derived address does not, so only its program can
// sign for it (trading pools, staking vaults, shared vaults, token emission programs).
export function holderKind(address: string | null | undefined): AuthorityHolder {
  if (!address || !isAddress(address)) return null
  return isOffCurveAddress(address) ? 'program' : 'wallet'
}
