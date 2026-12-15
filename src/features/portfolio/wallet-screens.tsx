import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  address as toAddress,
  appendTransactionMessageInstruction,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from '@solana/kit'
import { getTransferSolInstruction } from '@solana-program/system'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { Button } from 'heroui-native/button'
import { type Href, useRouter } from 'expo-router'
import { Fragment, useState } from 'react'
import { Alert, Pressable, ScrollView, Share, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'

import { solanaRpc } from '@/features/api/solana-rpc'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { shortAddress } from '@/features/scan/util/format'
import { isSolanaAddress, parseScanInput } from '@/features/scan/util/parse-scan-input'
import { openLink, ScanUiDivider, ScanUiSection } from '@/features/scan/ui/scan-ui-section'
import { MONO } from '@/features/scan/ui/scan-ui-tokens'
import {
  logEvent,
  removeProfile,
  setActiveProfile,
  upsertProfile,
  useProfiles,
} from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import {
  BASE_FEE_SOL,
  getLatestBlockhash,
  getSolBalance,
  RENT_MINIMUM_SOL,
  sendSignedTransaction,
  waitForConfirmation,
} from '@/features/trade/data-access/swap'
import { refreshWalletViews } from '@/features/wallet/data-access/wallet-chain'
import { describeError, errorForLog, PlainError } from '@/features/shell/data-access/friendly-error'
import {
  connectAnotherAccount,
  signAndSendWithWallet,
  useSigningWallet,
} from '@/features/wallet/data-access/wallet-session'
import { approveIn, forgetLocalWallet } from '@/features/wallet/data-access/local-wallet'
import { IconButton } from '@/features/shell/ui/icon-button'
import { Text, TextInput } from '@/features/shell/ui/text'

function Note({ text, tone }: { text: string; tone: 'ok' | 'error' | 'info' }) {
  return (
    <Text
      accessibilityLiveRegion="polite"
      className={`text-sm leading-5 ${tone === 'error' ? 'text-fail' : tone === 'ok' ? 'text-pass' : 'text-muted'}`}
    >
      {text}
    </Text>
  )
}

// ---------- Profiles: switch, add watch-only, connect another, remove ----------

const KIND_LABEL = { connected: 'Connected wallet', local: 'On this phone', watch: 'Watch only' } as const

// Removing a wallet whose key is on this phone deletes the key. Without the recovery words it is gone for good, so
// this asks first and says so.
function confirmRemoveLocal(label: string): Promise<boolean> {
  return new Promise((resolve) =>
    Alert.alert(
      `Remove ${label}?`,
      'This deletes its key from this phone. Only your recovery words can bring it back, so check you have them on paper first. Coins in it stay on Solana.',
      [
        { onPress: () => resolve(false), style: 'cancel', text: 'Keep it' },
        { onPress: () => resolve(true), style: 'destructive', text: 'Remove' },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  )
}

export function ProfilesScreen() {
  const router = useRouter()
  const wallet = useMobileWallet()
  const { active, items } = useProfiles()
  const { mutedColor, tintColor } = useTheme()
  const [input, setInput] = useState('')
  const [label, setLabel] = useState('')
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null)
  const [connectNote, setConnectNote] = useState<{ text: string; tone: 'ok' | 'error' | 'info' } | null>(null)

  const addWatch = () => {
    const parsed = parseScanInput(input)
    if (!parsed.ok)
      return setNote({ text: 'Paste a Solana wallet address (32 to 44 letters and numbers).', tone: 'error' })
    upsertProfile({ address: parsed.mint, kind: 'watch', label: label.trim() || `Wallet ${shortAddress(parsed.mint)}` })
    logEvent('wallet', 'Watch-only wallet added', shortAddress(parsed.mint))
    setInput('')
    setLabel('')
    setNote({ text: 'Added and selected. Balances load on the Wallet tab.', tone: 'ok' })
  }

  const connectAnother = async () => {
    setConnectNote({ text: 'Approve the connection in your wallet app.', tone: 'info' })
    try {
      const account = await connectAnotherAccount(wallet)
      upsertProfile({ address: account.address, kind: 'connected', label: account.label ?? 'Mobile wallet' })
      setConnectNote({ text: `Connected ${shortAddress(account.address)}. It is now the wallet you see.`, tone: 'ok' })
    } catch (error) {
      const { kind, message } = describeError(error, 'The wallet did not connect. Open your wallet app and try again.')
      const kept = wallet.account ? ' The wallet you had stays connected.' : ''
      setConnectNote({
        text: kind === 'cancelled' || kind === 'declined' ? `Nothing changed.${kept}` : message,
        tone: kind === 'cancelled' || kind === 'declined' ? 'info' : 'error',
      })
    }
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-6 px-4 pt-4 pb-10"
      keyboardShouldPersistTaps="handled"
    >
      <ScanUiSection
        note="Tap a wallet to make it the one you see. Wallets on this phone and connected wallets can pay and send; watch-only wallets can only be viewed."
        title="Wallets"
      >
        {items.length ? (
          items.map((p, index) => (
            <Fragment key={p.address}>
              {index > 0 ? <ScanUiDivider /> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: p.address === active }}
                className="min-h-16 flex-row items-center gap-3 px-4 py-3"
                onPress={() => {
                  setActiveProfile(p.address)
                  logEvent('wallet', 'Switched wallet', p.label)
                }}
              >
                <Ionicons
                  color={p.address === active ? tintColor : mutedColor}
                  name={p.address === active ? 'radio-button-on' : 'radio-button-off'}
                  size={22}
                />
                <View className="flex-1">
                  <Text className="text-base font-semibold text-foreground">{p.label}</Text>
                  <Text className="text-xs text-muted" style={MONO}>
                    {shortAddress(p.address)} · {KIND_LABEL[p.kind]}
                  </Text>
                </View>
                {p.kind === 'local' ? (
                  <Pressable
                    accessibilityLabel={`Recovery words of ${p.label}`}
                    accessibilityRole="button"
                    className="h-12 w-12 items-center justify-center"
                    onPress={() => router.push(`/wallet/backup?address=${p.address}` as Href)}
                  >
                    <Ionicons color={mutedColor} name="key-outline" size={20} />
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityLabel={`Remove ${p.label}`}
                  accessibilityRole="button"
                  className="h-12 w-12 items-center justify-center"
                  onPress={async () => {
                    if (p.kind === 'local') {
                      if (!(await confirmRemoveLocal(p.label))) return
                      await forgetLocalWallet(p.address)
                    }
                    removeProfile(p.address)
                    logEvent('wallet', 'Wallet removed', p.label)
                  }}
                >
                  <Ionicons color={mutedColor} name="trash-outline" size={20} />
                </Pressable>
              </Pressable>
            </Fragment>
          ))
        ) : (
          <Text className="p-4 text-sm text-muted">No wallets yet.</Text>
        )}
      </ScanUiSection>

      <View className="gap-3">
        <Text className="text-[19px] font-semibold text-foreground">New wallet on this phone</Text>
        <Text className="text-sm leading-5 text-muted">
          Make a Solana wallet right here, no other app needed. Create as many as you like, or bring one in with its
          recovery words.
        </Text>
        <View className="flex-row gap-3">
          <IconButton
            className="flex-1"
            icon="add-circle-outline"
            label="Create"
            onPress={() => router.push('/wallet/create' as Href)}
          />
          <IconButton
            className="flex-1"
            icon="download-outline"
            label="Import"
            onPress={() => router.push('/wallet/import' as Href)}
            variant="secondary"
          />
        </View>
      </View>

      <View className="gap-3">
        <Text className="text-[19px] font-semibold text-foreground">Connect a wallet</Text>
        <Text className="text-sm leading-5 text-muted">
          Opens Phantom, Solflare, the Seeker wallet or any Mobile Wallet Adapter wallet. Each connected wallet keeps
          its own keys; Mintseer only asks it to sign.
        </Text>
        <Button onPress={() => void connectAnother()} size="lg">
          {wallet.account ? 'Connect a different wallet' : 'Connect wallet'}
        </Button>
        {connectNote ? <Note text={connectNote.text} tone={connectNote.tone} /> : null}
      </View>

      {/* People look for "export private key" here. It says where each kind of wallet keeps it. */}
      <View className="gap-2 rounded-3xl bg-surface p-4">
        <View className="flex-row items-center gap-2">
          <Ionicons color={tintColor} name="key-outline" size={18} />
          <Text className="text-base font-semibold text-foreground">Private key and recovery phrase</Text>
        </View>
        <Text className="text-sm leading-5 text-muted">
          Wallets made in Mintseer: tap the key next to the wallet above to see its recovery words, after your
          phone&apos;s lock. They stay on this phone, encrypted, and are never sent anywhere.
        </Text>
        <Text className="text-sm leading-5 text-muted">
          Connected wallets: only your wallet app has the keys, so Mintseer cannot show them. In Phantom, open
          Settings, then your account, then Show Recovery Phrase.
        </Text>
        <Text className="text-sm leading-5 text-fail">
          Never paste them into a website, a chat or another app. Anyone who has them can take everything in the
          wallet.
        </Text>
      </View>

      <View className="gap-3">
        <Text className="text-[19px] font-semibold text-foreground">Add a watch-only wallet</Text>
        <TextInput
          accessibilityLabel="Wallet address"
          autoCapitalize="none"
          autoCorrect={false}
          className="min-h-12 rounded-2xl bg-surface px-4 text-base text-foreground"
          onChangeText={setInput}
          placeholder="Wallet address"
          placeholderTextColor={mutedColor}
          selectionColor={tintColor}
          style={MONO}
          value={input}
        />
        <TextInput
          accessibilityLabel="Name for this wallet"
          className="min-h-12 rounded-2xl bg-surface px-4 text-base text-foreground"
          onChangeText={setLabel}
          placeholder="Name (optional)"
          placeholderTextColor={mutedColor}
          value={label}
        />
        <View className="flex-row gap-3">
          <IconButton
            className="flex-1"
            onPress={async () => setInput((await Clipboard.getStringAsync()).trim())}
            variant="secondary"
            icon="clipboard-outline"
            label="Paste"
          />
          <IconButton
            className="flex-1"
            isDisabled={!input.trim()}
            onPress={addWatch}
            icon="add-circle-outline"
            label="Add wallet"
          />
        </View>
      </View>
      {note ? <Note text={note.text} tone={note.tone} /> : null}
    </ScrollView>
  )
}

// ---------- Receive (deposit) ----------

export function ReceiveScreen() {
  const { active, items } = useProfiles()
  const { cluster } = useAppCluster()
  const profile = items.find((p) => p.address === active) ?? items[0]
  const { isLight } = useTheme()
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' | 'info' } | null>(null)

  if (!profile)
    return <Text className="p-4 text-base text-muted">Add or connect a wallet first.</Text>

  const airdrop = async () => {
    setNote({ text: 'Asking the devnet faucet...', tone: 'info' })
    try {
      await solanaRpc<string>('requestAirdrop', [profile.address, 1_000_000_000], { network: 'devnet' })
      logEvent('transfer', 'Devnet SOL requested', '1 SOL')
      setNote({ text: '1 devnet SOL is on its way. It has no real value.', tone: 'ok' })
    } catch {
      // Solana closed the faucet to apps; test SOL now comes from its website, which asks for the address.
      await Clipboard.setStringAsync(profile.address)
      setNote({
        text: 'The faucet now works only on its website. Your address is copied: paste it on faucet.solana.com, pick Devnet and confirm.',
        tone: 'info',
      })
      openLink('https://faucet.solana.com')
    }
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="items-center gap-6 px-4 pt-6 pb-10"
    >
      <Text className="text-center text-base leading-6 text-muted">
        Send only Solana tokens to this address. Sending from another network loses the funds.
      </Text>
      <View className="rounded-xl bg-white p-4">
        <QRCode backgroundColor="#FFFFFF" color="#0A0A0A" size={220} value={profile.address} />
      </View>
      <Text className="px-6 text-center text-sm text-foreground" selectable style={MONO}>
        {profile.address}
      </Text>
      <View className="w-full flex-row gap-3">
        <IconButton
          className="flex-1"
          onPress={async () => {
            await Clipboard.setStringAsync(profile.address)
            void Haptics.selectionAsync()
            setNote({ text: 'Address copied.', tone: 'ok' })
          }}
          size="lg"
          icon="copy-outline"
          label="Copy address"
        />
        <IconButton
          className="flex-1"
          onPress={() => void Share.share({ message: profile.address })}
          size="lg"
          variant="secondary"
          icon="share-social-outline"
          label="Share"
        />
      </View>
      {cluster.id === 'solana:devnet' ? (
        <IconButton
          className="w-full"
          onPress={() => void airdrop()}
          variant="secondary"
          icon="water-outline"
          label="Get 1 devnet SOL for testing"
        />
      ) : null}
      {note ? <Note text={note.text} tone={note.tone} /> : null}
      <Text className="text-center text-xs text-muted" style={{ color: isLight ? '#737373' : '#A3A3A3' }}>
        Network for test transfers: {cluster.label ?? cluster.id}
      </Text>
    </ScrollView>
  )
}

// ---------- Send (withdraw SOL) on the selected cluster ----------

// A recipient is a bare Solana address, or the recipient part of a Solana Pay link (solana:<address>?...).
// Anything else is refused, so a pasted token link or a stray character can never become the destination.
function parseRecipient(input: string): string | null {
  const text = input.trim()
  const pay = /^solana:([1-9A-HJ-NP-Za-km-z]{32,44})(\?.*)?$/.exec(text)
  const candidate = pay ? pay[1] : text
  return isSolanaAddress(candidate) ? candidate : null
}

const TOKEN_PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']

// SOL sent to a token mint or a token account is lost, and a brand new address must receive at least the rent
// minimum. Returns why the address cannot receive this amount, if it cannot.
async function recipientProblem(address: string, url: string, sol: number): Promise<string | null> {
  try {
    const info = await solanaRpc<{ value: { owner: string; data: { parsed?: { type?: string } } } | null }>(
      'getAccountInfo',
      [address, { encoding: 'jsonParsed' }],
      { url },
    )
    const owner = info.value?.owner
    if (owner && TOKEN_PROGRAMS.includes(owner)) {
      return info.value?.data?.parsed?.type === 'mint'
        ? 'This is a token address, not a wallet. SOL sent to it is lost.'
        : 'This is a token account, not a wallet. Send to the wallet address instead.'
    }
    if (!info.value && sol < RENT_MINIMUM_SOL) {
      return `This address has never been used. Solana needs at least ${RENT_MINIMUM_SOL} SOL to open it, so send that much or more.`
    }
  } catch {
    // The network check is a safety net; the wallet still shows the transfer before it is signed.
  }
  return null
}

const fmtSol = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 6 })

// The sender must cover the amount and the fee, and either keep the rent minimum or empty the wallet completely.
async function balanceProblem(owner: string, url: string, sol: number): Promise<string | null> {
  const balance = await getSolBalance(owner, url).catch(() => null)
  if (balance === null) return null
  const most = Math.max(0, balance - BASE_FEE_SOL)
  if (sol > most + 1e-9) {
    return balance <= BASE_FEE_SOL
      ? `This wallet holds ${fmtSol(balance)} SOL, not enough to send anything.`
      : `This wallet holds ${fmtSol(balance)} SOL. After the network fee you can send up to ${fmtSol(most)} SOL.`
  }
  const left = balance - sol - BASE_FEE_SOL
  if (left > 1e-9 && left < RENT_MINIMUM_SOL) {
    return `Solana does not let a wallet keep less than ${RENT_MINIMUM_SOL} SOL. Send ${fmtSol(most)} SOL to empty it, or at most ${fmtSol(Math.max(0, balance - BASE_FEE_SOL - RENT_MINIMUM_SOL))} SOL to keep it open.`
  }
  return null
}

function confirmSend(sol: number, recipient: string, network: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      `Send ${sol} SOL?`,
      `To this address on ${network}:\n\n${recipient}\n\nCheck every character. Transfers cannot be undone.`,
      [
        { onPress: () => resolve(false), style: 'cancel', text: 'Cancel' },
        { onPress: () => resolve(true), text: 'Send' },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    )
  })
}

export function SendScreen() {
  const wallet = useMobileWallet()
  const signer = useSigningWallet(wallet)
  const { cluster } = useAppCluster()
  const queryClient = useQueryClient()
  const balance = useQuery({
    enabled: Boolean(signer.address),
    queryFn: () => getSolBalance(signer.address!, cluster.url),
    queryKey: ['send-balance', signer.address, cluster.url],
    staleTime: 15_000,
  })
  // Everything except the fee, which empties the wallet (allowed; keeping a balance below the rent minimum is not).
  const max = balance.data !== undefined ? Math.max(0, balance.data - BASE_FEE_SOL) : null
  const { mutedColor, tintColor } = useTheme()
  const [to, setTo] = useState('')
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' | 'info'; signature?: string } | null>(null)

  const send = async () => {
    const recipient = parseRecipient(to)
    const sol = Number(amount.replace(',', '.'))
    if (!recipient) return setNote({ text: 'Enter a wallet address only: 32 to 44 letters and numbers.', tone: 'error' })
    if (!Number.isFinite(sol) || sol <= 0) return setNote({ text: 'Enter an amount of SOL above zero.', tone: 'error' })
    if (signer.address === recipient) return setNote({ text: 'This is the wallet you are sending from.', tone: 'error' })
    setBusy(true)
    setNote({ text: 'Checking the address and your balance...', tone: 'info' })
    const problem =
      (await recipientProblem(recipient, cluster.url, sol)) ??
      (signer.address ? await balanceProblem(signer.address, cluster.url, sol) : null)
    if (problem) {
      setBusy(false)
      return setNote({ text: problem, tone: 'error' })
    }
    if (!(await confirmSend(sol, recipient, cluster.label ?? cluster.id))) {
      setBusy(false)
      return setNote(null)
    }
    setNote({ text: `Approve the transfer ${approveIn(signer.address)}.`, tone: 'info' })
    const build = async (from: string) => {
      const blockhash = await getLatestBlockhash(cluster.url)
      const source = createNoopSigner(toAddress(from))
      return compileTransaction(
        pipe(
          createTransactionMessage({ version: 0 }),
          (m) => setTransactionMessageFeePayer(source.address, m),
          (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
          (m) =>
            appendTransactionMessageInstruction(
              getTransferSolInstruction({
                amount: BigInt(Math.round(sol * 1e9)),
                destination: toAddress(recipient),
                source,
              }),
              m,
            ),
        ),
      )
    }
    try {
      // Known wallet: built first, so the wallet app only opens to approve. First connection: connect, check the
      // balance and build in the same visit. The wallet app sends the transfer itself when it can.
      const prebuilt = signer.address ? await build(signer.address) : null
      const { signature } = await signAndSendWithWallet(
        wallet,
        async (account) => {
          if (prebuilt) return prebuilt
          const short = await balanceProblem(account.address, cluster.url, sol)
          if (short) throw new PlainError(short)
          return build(account.address)
        },
        {
          sendSigned: (signed) => sendSignedTransaction(signed, cluster.url),
          signAs: signer.address,
          walletMaySend: wallet.chain === cluster.id,
        },
      )
      setNote({ signature, text: 'Sent. Waiting for Solana to confirm...', tone: 'info' })
      const confirmation = await waitForConfirmation(signature, cluster.url)
      if (confirmation.state === 'failed') {
        logEvent('error', 'Transfer failed', confirmation.reason)
        setNote({ signature, text: confirmation.reason.replace('The swap', 'The transfer'), tone: 'error' })
        return
      }
      logEvent('transfer', `Sent ${sol} SOL`, `to ${shortAddress(recipient)} on ${cluster.label ?? cluster.id}`)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
      setNote({
        signature,
        text:
          confirmation.state === 'confirmed'
            ? `Sent ${sol} SOL. Solana confirmed it.`
            : `Sent ${sol} SOL. It confirms in a few seconds.`,
        tone: 'ok',
      })
      refreshWalletViews(queryClient)
    } catch (error) {
      const { kind, message } = describeError(error, 'The transfer did not go through. Nothing left your wallet.')
      if (kind === 'cancelled' || kind === 'declined') {
        setNote({ text: message, tone: 'info' })
      } else {
        logEvent('error', 'Transfer failed', errorForLog(error, message))
        setNote({ text: message, tone: 'error' })
      }
    } finally {
      setBusy(false)
    }
  }

  const explorer = cluster.id === 'solana:mainnet' ? '' : `?cluster=${cluster.id.replace('solana:', '')}`

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-5 px-4 pt-4 pb-10"
      keyboardShouldPersistTaps="handled"
    >
      <Text className="text-sm leading-5 text-muted">
        Sends SOL on {cluster.label ?? cluster.id}. Change the network in Settings. Transfers cannot be undone.
      </Text>
      {signer.address ? (
        <View className="gap-1 rounded-2xl bg-surface px-4 py-3">
          <Text className="text-xs text-muted">From</Text>
          <Text className="text-base font-medium text-foreground" numberOfLines={1}>
            {signer.label ?? 'Your wallet'}{' '}
            <Text className="text-sm font-normal text-muted" style={MONO}>
              {shortAddress(signer.address)}
            </Text>
          </Text>
          <Text className="text-sm text-muted">
            {balance.isPending
              ? 'Balance...'
              : balance.data !== undefined
                ? `Balance ${fmtSol(balance.data)} SOL`
                : 'Balance not available right now'}
          </Text>
          {signer.differs && signer.shown ? (
            <Text className="text-xs leading-5 text-muted">
              Your wallet app signs with this wallet, not {signer.shown.label} ({shortAddress(signer.shown.address)})
              shown on the Wallet tab.
            </Text>
          ) : null}
        </View>
      ) : (
        <Text className="text-sm leading-5 text-muted">Your wallet app opens to connect when you send.</Text>
      )}
      <Text className="text-sm font-medium text-foreground">To</Text>
      <View className="flex-row gap-2">
        <TextInput
          accessibilityLabel="Recipient address"
          autoCapitalize="none"
          autoCorrect={false}
          className="min-h-12 flex-1 rounded-2xl bg-surface px-4 text-base text-foreground"
          onChangeText={setTo}
          placeholder="Solana address"
          placeholderTextColor={mutedColor}
          selectionColor={tintColor}
          style={MONO}
          value={to}
        />
        <Pressable
          accessibilityLabel="Paste address"
          accessibilityRole="button"
          className="h-12 w-12 items-center justify-center rounded-2xl bg-surface"
          onPress={async () => setTo((await Clipboard.getStringAsync()).trim())}
        >
          <Ionicons color={mutedColor} name="clipboard-outline" size={20} />
        </Pressable>
      </View>
      <View className="flex-row items-center justify-between">
        <Text className="text-sm font-medium text-foreground">Amount (SOL)</Text>
        {max !== null && max > 0 ? (
          <Pressable
            accessibilityLabel={`Send the whole balance, ${fmtSol(max)} SOL`}
            accessibilityRole="button"
            className="min-h-10 justify-center px-1"
            onPress={() => setAmount(String(Number(max.toFixed(9))))}
          >
            <Text className="text-sm text-brand">Max</Text>
          </Pressable>
        ) : null}
      </View>
      <TextInput
        accessibilityLabel="Amount in SOL"
        className="min-h-14 rounded-2xl bg-surface px-4 text-[23px] text-foreground"
        keyboardType="decimal-pad"
        onChangeText={setAmount}
        placeholder="0.0"
        placeholderTextColor={mutedColor}
        value={amount}
      />
      <Button isDisabled={busy} onPress={() => void send()} size="lg">
        {busy ? 'Waiting for your wallet...' : 'Review and send'}
      </Button>
      {note ? (
        <View className="gap-2">
          <Note text={note.text} tone={note.tone} />
          {note.signature ? (
            <Text
              className="text-sm text-brand"
              onPress={() => openLink(`https://solscan.io/tx/${note.signature}${explorer}`)}
            >
              View on Solscan
            </Text>
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  )
}
