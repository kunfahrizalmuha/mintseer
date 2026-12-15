import { getAddressCodec, getBase58Decoder, getBase64Encoder, type Address, type Transaction } from '@solana/kit'
import { transact, type KitMobileWallet, type useMobileWallet, type WalletAuthorization } from '@wallet-ui/react-native-kit'

import { logEvent, profilesStore, upsertProfile, useProfiles } from '@/features/settings/data-access/app-store'
import { showWalletHelp } from '@/features/wallet-help/wallet-help'
import { describeError, PlainError } from '@/features/shell/data-access/friendly-error'

import { addressBase64, isLocalWallet, signMessagesLocally, signTransactionsLocally } from './local-wallet'

// Every signature Mintseer asks for goes through here, in a single trip to the wallet app:
// 1. authorize with the saved connection read fresh from the store (a stale copy makes the wallet ask twice),
// 2. if the wallet no longer accepts it, ask for a fresh approval in the same session,
// 3. sign; if the wallet then says the connection is not valid for signing, approve again and sign once more.
// A first-time connect and the signature it was for are one visit to the wallet app, not two.

type MobileWallet = ReturnType<typeof useMobileWallet>
type Account = NonNullable<MobileWallet['account']>
type AuthorizationResult = Awaited<ReturnType<KitMobileWallet['authorize']>>

const codec = getAddressCodec()
const AUTH_FAILED = -1

function isAuthFailure(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === AUTH_FAILED
}

function toAccount(account: AuthorizationResult['accounts'][number]): Account {
  const address = codec.decode(getBase64Encoder().encode(account.address)) as Address
  return {
    address,
    addressBase64: account.address,
    icon: account.icon,
    label: account.label ?? `${address.slice(0, 8)}..${address.slice(-8)}`,
  }
}

async function remember(wallet: MobileWallet, result: AuthorizationResult, preferred?: string | null): Promise<Account> {
  const accounts = result.accounts.map(toAccount)
  if (!accounts.length) throw new PlainError('Your wallet app did not share an account. Open it, unlock it, then try again.')
  const previous = wallet.store.$selectedAccount.get()
  const selected =
    accounts.find((a) => a.address === preferred) ?? accounts.find((a) => a.address === previous?.address) ?? accounts[0]
  const authorization: WalletAuthorization = { accounts, authToken: result.auth_token, selectedAccount: selected }
  await wallet.store.persist(authorization)
  if (!previous || previous.address !== selected.address) {
    // A wallet the person just connected becomes the one the Wallet tab shows.
    upsertProfile({ address: selected.address, kind: 'connected', label: selected.label ?? 'Mobile wallet' }, true)
    logEvent('wallet', 'Wallet connected', `${selected.address.slice(0, 4)}...${selected.address.slice(-4)}`)
  }
  return selected
}

async function authorize(wallet: MobileWallet, session: KitMobileWallet, fresh: boolean, preferred?: string | null) {
  const base = { chain: wallet.chain, identity: wallet.identity }
  const token = fresh ? undefined : wallet.store.$authToken.get()
  try {
    return await remember(wallet, await session.authorize(token ? { ...base, auth_token: token } : base), preferred)
  } catch (error) {
    if (!token || !isAuthFailure(error)) throw error
    return remember(wallet, await session.authorize(base), preferred)
  }
}

const short = (address: string) => `${address.slice(0, 4)}...${address.slice(-4)}`

// Opens the wallet app once, makes sure Mintseer is approved, then runs `request` with the account that signs.
// With `signAs`, the request was prepared for that address: if the wallet app is now on another account, it stops
// here with the reason, instead of returning a signature that does not fit.
export async function withWallet<T>(
  wallet: MobileWallet,
  request: (session: KitMobileWallet, account: Account) => Promise<T>,
  signAs?: string | null,
): Promise<T> {
  const preferred = signAs
  const sameAccount = (account: Account) => {
    if (signAs && account.address !== signAs) {
      throw new PlainError(
        `Your wallet app is now on account ${short(account.address)}, not ${short(signAs)}, so nothing was signed. Connect again to use ${short(account.address)}, or switch back in your wallet app.`,
      )
    }
    return account
  }
  try {
    return await transact(async (session) => {
      const account = sameAccount(await authorize(wallet, session, false, preferred))
      try {
        return await request(session, account)
      } catch (error) {
        if (!isAuthFailure(error)) throw error
        // The wallet dropped Mintseer's approval between the two steps: approve again, then sign once more, as long
        // as the wallet still uses the same account the request was prepared for.
        return request(session, sameAccount(await authorize(wallet, session, true, preferred)))
      }
    })
  } catch (error) {
    const { kind } = describeError(error)
    if (kind === 'no-wallet') showWalletHelp()
    // A saved approval the wallet refuses for good is cleared, so the next tap starts a clean connection.
    if (kind === 'wallet-auth') await wallet.store.persist(null).catch(() => undefined)
    throw error
  }
}

// A wallet created in Mintseer signs on the phone; any other goes to the wallet app.
function localAccount(address: string): Account {
  const profile = profilesStore.get().items.find((p) => p.address === address)
  return { address: address as Address, addressBase64: addressBase64(address), label: profile?.label ?? 'Mintseer wallet' } as Account
}

export function signWithWallet<T extends Transaction>(
  wallet: MobileWallet,
  transactions: T[],
  preferred?: string | null,
): Promise<T[]> {
  if (preferred && isLocalWallet(preferred)) {
    return signTransactionsLocally(preferred, transactions, localAccount(preferred).label)
  }
  return withWallet(wallet, (session) => session.signTransactions({ transactions }), preferred)
}

export function signMessagesWithWallet(
  wallet: MobileWallet,
  messages: Uint8Array[],
  preferred?: string | null,
): Promise<{ signed: Uint8Array[]; account: Account }> {
  if (preferred && isLocalWallet(preferred)) {
    const account = localAccount(preferred)
    return signMessagesLocally(preferred, messages, account.label).then((signed) => ({ account, signed }))
  }
  return withWallet(
    wallet,
    async (session, account) => ({
      account,
      signed: await session.signMessages({ addresses: messages.map(() => account.addressBase64), payloads: messages }),
    }),
    preferred,
  )
}

const base58 = getBase58Decoder()

// A wallet without "sign and send" answers with "method not found" or a plain "not supported".
function isUnsupported(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code
  const text = error instanceof Error ? error.message : ''
  return code === -32601 || /not.?supported|not.?implemented|method not found|unknown method/i.test(text)
}

// One approval in the wallet app, then the transaction reaches Solana. The wallet signs, and Mintseer sends with
// `sendSigned`, which waits until Mintseer is back on screen and retries through the proxy (tested end to end on
// mainnet). Letting the wallet send it instead failed in practice (Phantom on a real phone, the reference fake
// wallet on the emulator), so the wallet's own sending is only used for wallets that cannot just sign.
export async function signAndSendWithWallet(
  wallet: MobileWallet,
  prepare: (account: Account) => Promise<Transaction>,
  options: { signAs?: string | null; walletMaySend: boolean; sendSigned: (signed: Transaction) => Promise<string> },
): Promise<{ signature: string; sentBy: 'wallet' | 'mintseer' }> {
  if (options.signAs && isLocalWallet(options.signAs)) {
    const account = localAccount(options.signAs)
    const [signed] = await signTransactionsLocally(options.signAs, [await prepare(account)], account.label)
    return { sentBy: 'mintseer', signature: await options.sendSigned(signed) }
  }
  const result = await withWallet(
    wallet,
    async (session, account): Promise<{ signature: string } | { signed: Transaction }> => {
      const transaction = await prepare(account)
      try {
        const [signed] = await session.signTransactions({ transactions: [transaction] })
        return { signed }
      } catch (error) {
        if (!options.walletMaySend || !isUnsupported(error)) throw error
      }
      const [signature] = await session.signAndSendTransactions({ transactions: [transaction] })
      if (!signature) throw new PlainError('Your wallet app did not return a signature. Check its history before trying again.')
      return { signature: base58.decode(signature) }
    },
    options.signAs,
  )
  if ('signature' in result) return { sentBy: 'wallet', signature: result.signature }
  return { sentBy: 'mintseer', signature: await options.sendSigned(result.signed) }
}

// Connects without signing anything (the Connect buttons).
export function connectOnce(wallet: MobileWallet): Promise<Account> {
  return withWallet(wallet, async (_session, account) => account)
}

// Asks the wallet app for a new approval without the saved one, so the person can pick another account. The saved
// connection is only replaced once the new one is approved; cancelling keeps the wallet that was connected.
export async function connectAnotherAccount(wallet: MobileWallet): Promise<Account> {
  try {
    return await transact((session) => authorize(wallet, session, true))
  } catch (error) {
    if (describeError(error).kind === 'no-wallet') showWalletHelp()
    throw error
  }
}

// Which wallet signs: the one the Wallet tab shows when the wallet app has approved it, otherwise the account the
// wallet app is connected with. `differs` tells the screen to say so, since the person may expect the shown one.
export function useSigningWallet(wallet: MobileWallet) {
  const { active, items } = useProfiles()
  const shown = items.find((p) => p.address === active) ?? items[0]
  const approved = (wallet.accounts ?? []).map((a) => a.address as string)
  // A wallet created in Mintseer can always sign: its key is on this phone.
  if (shown && shown.kind === 'local') return { address: shown.address, differs: false, label: shown.label, shown }
  const shownCanSign = Boolean(shown && shown.kind === 'connected' && approved.includes(shown.address))
  const address = shownCanSign ? shown!.address : (wallet.account?.address ?? null)
  const label = shownCanSign ? shown!.label : (wallet.account?.label ?? null)
  return { address, differs: Boolean(shown && address && shown.address !== address), label, shown }
}
