import { ed25519 } from '@noble/curves/ed25519.js'
import { hmac } from '@noble/hashes/hmac.js'
import { sha512 } from '@noble/hashes/sha2.js'
import { generateMnemonic, mnemonicToSeed, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { getBase58Decoder, getBase58Encoder, type Address, type Transaction } from '@solana/kit'
import * as LocalAuthentication from 'expo-local-authentication'
import * as SecureStore from 'expo-secure-store'
import { Alert } from 'react-native'

import { profilesStore } from '@/features/settings/data-access/app-store'
import { PlainError } from '@/features/shell/data-access/friendly-error'

// Wallets created on this phone. The recovery phrase and the signing key never leave the device: Expo SecureStore
// keeps them encrypted with a key held by the Android Keystore, and nothing is sent to any server. Every signature
// needs the phone's own lock (fingerprint, face or PIN) first. The key comes from the phrase on m/44'/501'/0'/0',
// the path Phantom, Solflare and Backpack use, so the same 12 words open the same wallet in those apps.

const STORE_OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }
const PATH = [44, 501, 0, 0]
const base58Out = getBase58Decoder()
const base58In = getBase58Encoder()
const textBytes = (s: string) => new TextEncoder().encode(s)

const phraseKey = (address: string) => `mintseer.wallet.${address}.phrase`
const secretKey = (address: string) => `mintseer.wallet.${address}.key`

// SLIP-0010 for ed25519: hardened steps only.
function derive(seed: Uint8Array): Uint8Array {
  let node = hmac(sha512, textBytes('ed25519 seed'), seed)
  for (const index of PATH) {
    const data = new Uint8Array(37)
    data.set(node.slice(0, 32), 1)
    new DataView(data.buffer).setUint32(33, (index | 0x80000000) >>> 0, false)
    node = hmac(sha512, node.slice(32), data)
  }
  return node.slice(0, 32)
}

export function normalizePhrase(text: string): string {
  return text.trim().toLowerCase().split(/\s+/).join(' ')
}

export function isValidPhrase(text: string): boolean {
  return validateMnemonic(normalizePhrase(text), wordlist)
}

export function newPhrase(): string {
  return generateMnemonic(wordlist, 128) // 12 words
}

// The wallet a phrase opens: its private key and its address. The seed step (PBKDF2, 2048 rounds) is slow on
// purpose; the async form lets the screen keep animating while it runs.
export async function walletFromPhrase(phrase: string): Promise<{ address: Address; secret: Uint8Array }> {
  const secret = derive(await mnemonicToSeed(normalizePhrase(phrase)))
  return { address: base58Out.decode(ed25519.getPublicKey(secret)) as Address, secret }
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
const unhex = (s: string) => new Uint8Array(s.match(/../g)!.map((h) => parseInt(h, 16)))

export async function saveLocalWallet(phrase: string): Promise<Address> {
  const { address, secret } = await walletFromPhrase(phrase)
  await SecureStore.setItemAsync(phraseKey(address), normalizePhrase(phrase), STORE_OPTIONS)
  await SecureStore.setItemAsync(secretKey(address), hex(secret), STORE_OPTIONS)
  return address
}

export async function forgetLocalWallet(address: string): Promise<void> {
  await SecureStore.deleteItemAsync(phraseKey(address), STORE_OPTIONS).catch(() => undefined)
  await SecureStore.deleteItemAsync(secretKey(address), STORE_OPTIONS).catch(() => undefined)
}

// Whether this address is a wallet whose key lives on this phone (read from the saved wallet list).
export function isLocalWallet(address: string | null | undefined): boolean {
  if (!address) return false
  return profilesStore.get().items.some((p) => p.address === address && p.kind === 'local')
}

// Where the person approves a signature, for status lines: "Approve it <here>."
export function approveIn(address: string | null | undefined): string {
  return isLocalWallet(address) ? 'with your phone lock' : 'in your wallet app'
}

// The phone's own lock approves every use of the key. A phone with no screen lock gets a plain confirmation, and is
// told to set one, since anyone holding it could approve.
export async function approveWithPhoneLock(reason: string): Promise<void> {
  const [hardware, enrolled, level] = await Promise.all([
    LocalAuthentication.hasHardwareAsync().catch(() => false),
    LocalAuthentication.isEnrolledAsync().catch(() => false),
    LocalAuthentication.getEnrolledLevelAsync().catch(() => LocalAuthentication.SecurityLevel.NONE),
  ])
  if ((hardware && enrolled) || level !== LocalAuthentication.SecurityLevel.NONE) {
    const result = await LocalAuthentication.authenticateAsync({
      cancelLabel: 'Cancel',
      disableDeviceFallback: false,
      promptMessage: reason,
    })
    if (!result.success) throw new PlainError('Not approved, so nothing was signed.')
    return
  }
  const ok = await new Promise<boolean>((resolve) =>
    Alert.alert(
      reason,
      'This phone has no screen lock, so anyone holding it could approve this. Set a screen lock in Android settings to protect your wallet.',
      [
        { onPress: () => resolve(false), style: 'cancel', text: 'Cancel' },
        { onPress: () => resolve(true), text: 'Approve' },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  )
  if (!ok) throw new PlainError('Not approved, so nothing was signed.')
}

async function secretOf(address: string): Promise<Uint8Array> {
  const stored = await SecureStore.getItemAsync(secretKey(address), STORE_OPTIONS)
  if (!stored)
    throw new PlainError('This wallet is not on this phone any more. Import it again with its recovery phrase.')
  const secret = unhex(stored)
  // The stored key must still belong to this address.
  if (base58Out.decode(ed25519.getPublicKey(secret)) !== address) {
    throw new PlainError('The key saved for this wallet does not match it, so nothing was signed.')
  }
  return secret
}

export async function revealPhrase(address: string): Promise<string> {
  await approveWithPhoneLock('Show your recovery phrase')
  const phrase = await SecureStore.getItemAsync(phraseKey(address), STORE_OPTIONS)
  if (!phrase) throw new PlainError('No recovery phrase is saved for this wallet on this phone.')
  return phrase
}

// Signs on the phone: one approval with the phone's lock covers the whole batch.
export async function signTransactionsLocally<T extends Transaction>(
  address: string,
  transactions: T[],
  label?: string,
): Promise<T[]> {
  await approveWithPhoneLock(`Approve with ${label ?? 'your Mintseer wallet'}`)
  const secret = await secretOf(address)
  return transactions.map((tx) => {
    if (!(address in tx.signatures)) {
      throw new PlainError('This transaction is not for this wallet, so nothing was signed.')
    }
    const signature = ed25519.sign(new Uint8Array(tx.messageBytes), secret)
    return { ...tx, signatures: { ...tx.signatures, [address]: signature } } as T
  })
}

export async function signMessagesLocally(
  address: string,
  messages: Uint8Array[],
  label?: string,
): Promise<Uint8Array[]> {
  await approveWithPhoneLock(`Sign a message with ${label ?? 'your Mintseer wallet'}`)
  const secret = await secretOf(address)
  return messages.map((m) => ed25519.sign(m, secret))
}

// The 32 public key bytes in base64, the form Mobile Wallet Adapter accounts carry.
export function addressBase64(address: string): string {
  const bytes = base58In.encode(address)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary)
}
