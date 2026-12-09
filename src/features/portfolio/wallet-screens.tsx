import Ionicons from '@expo/vector-icons/Ionicons'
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
import { connectWallet, helpIfNoWallet } from '@/features/wallet-help/wallet-help'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { Button } from 'heroui-native/button'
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
import { getLatestBlockhash, sendSignedTransaction } from '@/features/trade/data-access/swap'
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

export function ProfilesScreen() {
  const wallet = useMobileWallet()
  const { active, items } = useProfiles()
  const { mutedColor, tintColor } = useTheme()
  const [input, setInput] = useState('')
  const [label, setLabel] = useState('')
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null)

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
    try {
      if (wallet.account) await wallet.disconnect()
      const account = await connectWallet(wallet.connect)
      upsertProfile({ address: account.address, kind: 'connected', label: account.label ?? 'Mobile wallet' })
      logEvent('wallet', 'Wallet connected', shortAddress(account.address))
      setNote({ text: `Connected ${shortAddress(account.address)}.`, tone: 'ok' })
    } catch (error) {
      const missing = helpIfNoWallet(error)
      setNote({
        text: missing
          ? 'No wallet app on this phone yet. Install one, create your wallet, then connect.'
          : 'The wallet did not connect. Open your wallet app and try again.',
        tone: 'error',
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
        note="Tap a wallet to make it the one you see. Connected wallets can sign; watch-only wallets can only be viewed."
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
                    {shortAddress(p.address)} · {p.kind === 'connected' ? 'Connected wallet' : 'Watch only'}
                  </Text>
                </View>
                <Pressable
                  accessibilityLabel={`Remove ${p.label}`}
                  accessibilityRole="button"
                  className="h-12 w-12 items-center justify-center"
                  onPress={() => {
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
        <Text className="text-[19px] font-semibold text-foreground">Connect a wallet</Text>
        <Text className="text-sm leading-5 text-muted">
          Opens Phantom, Solflare, the Seeker wallet or any Mobile Wallet Adapter wallet. Each connected wallet keeps
          its own keys; Mintseer only asks it to sign.
        </Text>
        <Button onPress={() => void connectAnother()} size="lg">
          {wallet.account ? 'Connect a different wallet' : 'Connect wallet'}
        </Button>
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
      setNote({
        text: 'The devnet faucet is busy or rate limited. Try faucet.solana.com in the browser tab.',
        tone: 'error',
      })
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

// SOL sent to a token mint or a token account is lost. Returns why the address cannot receive SOL, if it cannot.
async function recipientProblem(address: string, url: string): Promise<string | null> {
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
  } catch {
    // The network check is a safety net; the wallet still shows the transfer before it is signed.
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
  const { cluster } = useAppCluster()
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
    setBusy(true)
    const problem = await recipientProblem(recipient, cluster.url)
    if (problem) {
      setBusy(false)
      return setNote({ text: problem, tone: 'error' })
    }
    if (!(await confirmSend(sol, recipient, cluster.label ?? cluster.id))) {
      setBusy(false)
      return setNote(null)
    }
    setNote({ text: 'Your wallet will ask you to approve the transfer.', tone: 'info' })
    try {
      const account = wallet.account ?? (await connectWallet(wallet.connect))
      const blockhash = await getLatestBlockhash(cluster.url)
      const source = createNoopSigner(toAddress(account.address))
      const message = pipe(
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
      )
      const signed = await wallet.signTransactions(compileTransaction(message))
      const signature = await sendSignedTransaction(signed, cluster.url)
      logEvent('transfer', `Sent ${sol} SOL`, `to ${shortAddress(recipient)} on ${cluster.label ?? cluster.id}`)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
      setNote({ signature, text: `Sent ${sol} SOL. It confirms in a few seconds.`, tone: 'ok' })
    } catch (error) {
      helpIfNoWallet(error)
      const text = error instanceof Error ? error.message : 'The transfer did not go through.'
      logEvent('error', 'Transfer failed', text)
      setNote({ text, tone: 'error' })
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
      <Text className="text-sm font-medium text-foreground">Amount (SOL)</Text>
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
