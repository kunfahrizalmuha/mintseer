import {
  type Address,
  getAddressEncoder,
  getBase58Encoder,
  getBase64Decoder,
  getBase64Encoder,
  getPublicKeyFromAddress,
  getSignatureFromTransaction,
  getTransactionDecoder,
  getTransactionEncoder,
  type ReadonlyUint8Array,
  type SignatureBytes,
  type Transaction,
  verifySignature,
} from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { helpIfNoWallet } from '@/features/wallet-help/wallet-help'
import { describeError } from '@/features/shell/data-access/friendly-error'
import { connectOnce, signMessagesWithWallet, signWithWallet } from '@/features/wallet/data-access/wallet-session'
import { type RefObject, useRef } from 'react'
import { Alert } from 'react-native'
import type WebView from 'react-native-webview'

import { sendTransactionWithRetry, type SolanaNetwork } from '@/features/api/solana-rpc'
import {
  connectedAppsStore,
  forgetConnectedApp,
  logEvent,
  recordConnectedApp,
  upsertProfile,
} from '@/features/settings/data-access/app-store'

import { hostOf, originOf } from './data-access/browser-store'
import { checkSite, siteWarning } from './data-access/site-check'

// The app side of the in-page wallet (see wallet-bridge-script.ts). Requests run one at a time, because the
// wallet app can only hold one Mobile Wallet Adapter session.

export type WalletRequest = {
  type: 'mintseer-wallet'
  token: string
  id: number
  method: string
  params: {
    silent?: boolean
    chain?: string
    transactions?: string[]
    messages?: string[]
    options?: { skipPreflight?: boolean; preflightCommitment?: string; maxRetries?: number; minContextSlot?: number }
  }
}

const REJECTED = 4001
const UNAUTHORIZED = 4100
const INTERNAL = -32603
const MAX_ITEMS = 20

class BridgeError extends Error {
  code: number
  constructor(message: string, code = REJECTED) {
    super(message)
    this.code = code
  }
}

const toBase64 = (bytes: ReadonlyUint8Array) => getBase64Decoder().decode(bytes)
const fromBase64 = (text: string) => getBase64Encoder().encode(text)

function networkOf(chain: string | undefined): SolanaNetwork {
  if (chain === 'solana:devnet') return 'devnet'
  if (chain === 'solana:testnet') return 'testnet'
  return 'mainnet'
}

function ask(title: string, body: string, confirm: string, danger = false): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      body,
      [
        { onPress: () => resolve(false), style: 'cancel', text: 'Cancel' },
        { onPress: () => resolve(true), style: danger ? 'destructive' : 'default', text: confirm },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    )
  })
}

// Sites get the standard wallet codes (4001 means the person said no) and a plain sentence.
function walletError(error: unknown): BridgeError {
  if (error instanceof BridgeError) return error
  const { kind, message } = describeError(error, 'The wallet request failed.')
  if (kind === 'no-wallet') {
    // The help sheet (how to get a wallet) is already open, or opens now for signing requests.
    helpIfNoWallet(error)
    return new BridgeError('No wallet app is installed.', INTERNAL)
  }
  if (kind === 'cancelled' || kind === 'declined') return new BridgeError('The request was rejected.')
  return new BridgeError(message, INTERNAL)
}

function accountOut(account: { address: Address; label?: string }) {
  return {
    address: account.address,
    label: account.label ?? 'Mobile wallet',
    publicKey: toBase64(getAddressEncoder().encode(account.address)),
  }
}

// Wallets differ in what they return for a signed message: the message with the signature after it, the signature
// before the message, or the signature alone. The one that verifies against the account is the signature.
async function signatureOf(signed: Uint8Array, message: Uint8Array, owner: Address): Promise<Uint8Array> {
  const candidates =
    signed.length === 64 ? [signed] : [signed.slice(signed.length - 64), signed.slice(0, 64)].filter((c) => c.length === 64)
  let key: CryptoKey
  try {
    key = await getPublicKeyFromAddress(owner)
  } catch {
    // No Ed25519 support on this phone: fall back to the usual layout.
    return candidates[0]
  }
  for (const candidate of candidates) {
    if (await verifySignature(key, candidate as SignatureBytes, message).catch(() => false)) return candidate
  }
  throw new BridgeError('The wallet returned a signature that does not match this account.', INTERNAL)
}

function isConnected(origin: string) {
  return connectedAppsStore.get().some((a) => a.origin === origin)
}

export function useBrowserWallet(webRef: RefObject<WebView | null>, token: string) {
  const wallet = useMobileWallet()
  const queue = useRef<Promise<void>>(Promise.resolve())

  const reply = (id: number, ok: boolean, result: unknown) => {
    const args = [JSON.stringify(token), id, ok, JSON.stringify(result ?? null)].join(',')
    webRef.current?.injectJavaScript(`window.__mintseerWalletReply&&window.__mintseerWalletReply(${args});true;`)
  }

  // A fake site gets a second, louder warning before anything is signed.
  const guardSigning = async (pageUrl: string) => {
    const warning = siteWarning(checkSite(pageUrl), hostOf(pageUrl))
    if (!warning) return
    const go = await ask(warning.title, warning.signBody, 'Continue', true)
    if (!go) throw new BridgeError('The request was rejected.')
  }

  const connect = async (pageUrl: string, title: string, silent: boolean) => {
    const origin = originOf(pageUrl)
    const host = hostOf(pageUrl)
    const known = isConnected(origin)
    const current = wallet.account
    // Pages reconnect quietly on load; that only works for a site the user already connected.
    if (silent) {
      if (!known || !current) return { accounts: [] }
      // The site now sees the wallet that is connected at this moment; the list in Settings follows.
      recordConnectedApp(origin, title || host, current.address)
      return { accounts: [accountOut(current)] }
    }
    if (!known) {
      const warning = siteWarning(checkSite(pageUrl), host)
      const go = warning
        ? await ask(warning.title, warning.body, 'Connect anyway', true)
        : await ask(
            `Connect to ${host}?`,
            `${host} will see your wallet address and can ask for approvals. Your wallet app shows every request, and nothing is signed until you approve it there.`,
            'Connect',
          )
      if (!go) throw new BridgeError('The user did not connect.')
    }
    const account = current ?? (await connectOnce(wallet))
    upsertProfile({ address: account.address, kind: 'connected', label: account.label ?? 'Mobile wallet' }, false)
    recordConnectedApp(origin, title || host, account.address)
    logEvent('browser', 'Connected wallet to site', host)
    return { accounts: [accountOut(account)] }
  }

  const decodeTransactions = (list: string[] | undefined): Transaction[] => {
    if (!list?.length || list.length > MAX_ITEMS) throw new BridgeError('No transaction to sign.', INTERNAL)
    return list.map((b64) => getTransactionDecoder().decode(fromBase64(b64)))
  }

  const run = async (request: WalletRequest, pageUrl: string, title: string): Promise<unknown> => {
    const { method, params } = request
    if (method === 'connect') return connect(pageUrl, title, Boolean(params.silent))
    if (method === 'disconnect') {
      // The site's own Disconnect button: forget it, so it cannot reconnect quietly on the next visit.
      forgetConnectedApp(originOf(pageUrl))
      logEvent('browser', 'Site disconnected the wallet', hostOf(pageUrl))
      return null
    }
    if (!isConnected(originOf(pageUrl)) || !wallet.account) {
      throw new BridgeError('Connect the wallet to this site first.', UNAUTHORIZED)
    }
    await guardSigning(pageUrl)

    // The site was given one account when it connected; only that account may sign for it.
    const owner =
      connectedAppsStore.get().find((a) => a.origin === originOf(pageUrl))?.wallet ?? wallet.account.address
    if (method === 'signTransaction') {
      const signed = await signWithWallet(wallet, decodeTransactions(params.transactions), owner)
      logEvent('browser', 'Signed a transaction for site', hostOf(pageUrl))
      return { transactions: signed.map((tx) => toBase64(getTransactionEncoder().encode(tx))) }
    }

    if (method === 'signAndSendTransaction') {
      const signed = await signWithWallet(wallet, decodeTransactions(params.transactions), owner)
      const network = networkOf(params.chain)
      const o = params.options ?? {}
      const signatures: string[] = []
      for (const tx of signed) {
        // Sent through Mintseer's own RPC path (direct, then the proxy), retried while the phone comes back from the
        // wallet app; it still works where the phone cannot reach the public host.
        const signature = await sendTransactionWithRetry(
          toBase64(getTransactionEncoder().encode(tx)),
          getSignatureFromTransaction(tx),
          {
            maxRetries: o.maxRetries ?? 3,
            preflightCommitment: o.preflightCommitment ?? 'confirmed',
            skipPreflight: o.skipPreflight ?? false,
            ...(o.minContextSlot !== undefined ? { minContextSlot: o.minContextSlot } : {}),
          },
          { network },
        )
        signatures.push(toBase64(getBase58Encoder().encode(signature)))
      }
      logEvent('browser', 'Sent a transaction for site', hostOf(pageUrl))
      return { signatures }
    }

    if (method === 'signMessage') {
      const messages = params.messages ?? []
      if (!messages.length || messages.length > MAX_ITEMS) throw new BridgeError('No message to sign.', INTERNAL)
      const payloads = messages.map((m) => new Uint8Array(fromBase64(m)))
      const { account, signed } = await signMessagesWithWallet(wallet, payloads, owner)
      const signatures = await Promise.all(signed.map((bytes, i) => signatureOf(bytes, payloads[i], account.address)))
      logEvent('browser', 'Signed a message for site', hostOf(pageUrl))
      return { signatures: signatures.map(toBase64) }
    }

    throw new BridgeError(`Mintseer does not support ${method}.`, INTERNAL)
  }

  // Returns true when the message belonged to the wallet bridge.
  return (raw: unknown, pageUrl: string, title: string): boolean => {
    const request = raw as Partial<WalletRequest>
    if (request?.type !== 'mintseer-wallet') return false
    if (request.token !== token || typeof request.id !== 'number' || typeof request.method !== 'string') return true
    const job = request as WalletRequest
    queue.current = queue.current.then(async () => {
      try {
        reply(job.id, true, await run(job, pageUrl, title))
      } catch (error) {
        const failure = walletError(error)
        if (failure.code !== REJECTED) logEvent('error', 'Wallet request from site failed', failure.message)
        reply(job.id, false, { code: failure.code, message: failure.message })
      }
    })
    return true
  }
}
