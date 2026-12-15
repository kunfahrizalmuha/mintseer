import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { type Href, useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, ScrollView, Share, View } from 'react-native'
import { createMMKV } from 'react-native-mmkv'
import QRCode from 'react-native-qrcode-svg'

import { shortAddress } from '@/features/scan/util/format'
import { NUMERIC } from '@/features/scan/ui/scan-ui-tokens'
import { logEvent, useProfiles, useSettings } from '@/features/settings/data-access/app-store'
import { describeError, friendlyError } from '@/features/shell/data-access/friendly-error'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { IconButton } from '@/features/shell/ui/icon-button'
import { Text, TextInput } from '@/features/shell/ui/text'
import { sendSignedTransaction, waitForConfirmation } from '@/features/trade/data-access/swap'
import { refreshWalletViews } from '@/features/wallet/data-access/wallet-chain'
import { approveIn } from '@/features/wallet/data-access/local-wallet'
import { signAndSendWithWallet, useSigningWallet } from '@/features/wallet/data-access/wallet-session'

import {
  buildOpenUsdcAccount,
  buildPayLink,
  fiatToUsdc,
  findPayment,
  formatMoney,
  formatRate,
  MAX_PAYMENT_USDC,
  newestSignature,
  parseFiatInput,
  usdcAccountOf,
  usdcAccountState,
  usdcText,
  useUsdcPrice,
} from './data-access/solana-pay'
import { PaidPanel, PayNote, type Tone } from './pay-ui'

// Get paid: the point of sale. The shop types a price in its own currency, Mintseer shows a Solana Pay QR code for
// the same value in USDC, and watches Solana until the money arrives, whatever token the customer paid with.

const storage = createMMKV({ id: 'mintseer-pay' })
const POLL_MS = 3000
const GIVE_UP_MS = 20 * 60_000
// Read the clock outside render (the React compiler treats Date.now() in a component as impure).
const nowMs = () => Date.now()

type Sale = {
  link: string
  units: bigint | null // null: the counter QR, any amount
  fiat: number | null
  currency: string
  account: string
  until: string | null
  startedAt: number
}

export function GetPaidFeature() {
  const router = useRouter()
  const wallet = useMobileWallet()
  const signer = useSigningWallet(wallet)
  const queryClient = useQueryClient()
  const { mutedColor, tintColor } = useTheme()
  const { active, items } = useProfiles()
  const profile = items.find((p) => p.address === active) ?? items[0]
  const currency = useSettings().currency || 'usd'
  const price = useUsdcPrice(currency)
  const [shop, setShop] = useState(() => storage.getString('shop') ?? '')
  const [amountText, setAmountText] = useState('')
  const [sale, setSale] = useState<Sale | null>(null)
  const [paid, setPaid] = useState<{ signature: string; payer: string | null; units: bigint } | null>(null)
  const [note, setNote] = useState<{ text: string; tone: Tone; signature?: string } | null>(null)
  const [late, setLate] = useState(false)
  const [busy, setBusy] = useState(false)

  const usdcAccount = useQuery({
    enabled: Boolean(profile),
    queryFn: async () => {
      const account = await usdcAccountOf(profile!.address)
      return { account, state: await usdcAccountState(account) }
    },
    queryKey: ['pay-usdc-account', profile?.address],
    staleTime: 30_000,
  })

  const fiat = parseFiatInput(amountText)
  const units = fiat !== null && price.data ? fiatToUsdc(fiat, price.data) : null
  const tooBig = units !== null && units > BigInt(MAX_PAYMENT_USDC) * 1_000_000n

  // Watching for the payment: every few seconds while a QR code is up, never longer than 20 minutes in one go.
  const seen = useRef(new Set<string>())
  useEffect(() => {
    if (!sale || paid || !profile) return
    let stopped = false
    seen.current = new Set()
    const tick = async () => {
      if (stopped) return
      if (nowMs() - sale.startedAt > GIVE_UP_MS) {
        setLate(true)
        return
      }
      try {
        const found = await findPayment({
          account: sale.account,
          recipient: profile.address,
          seen: seen.current,
          units: sale.units ?? 1n,
          until: sale.until,
        })
        if (found && !stopped) {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
          logEvent(
            'transfer',
            `Got paid ${usdcText(found.units)} USDC`,
            found.payer ? `from ${shortAddress(found.payer)}` : undefined,
          )
          setPaid(found)
          refreshWalletViews(queryClient)
          return
        }
      } catch {
        // A missed check is fine; the next one asks again.
      }
      if (!stopped) timer = setTimeout(() => void tick(), POLL_MS)
    }
    let timer = setTimeout(() => void tick(), POLL_MS)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [sale, paid, profile, queryClient])

  if (!profile) {
    return (
      <View className="flex-1 gap-4 bg-background p-5">
        <Text className="text-base leading-6 text-foreground">
          Add or connect the wallet that should receive the money first.
        </Text>
        <Button onPress={() => router.push('/wallet/profiles' as Href)} size="lg">
          Add a wallet
        </Button>
      </View>
    )
  }

  const start = async (anyAmount: boolean) => {
    const account = usdcAccount.data?.account ?? (await usdcAccountOf(profile.address))
    const until = await newestSignature(account).catch(() => null)
    const amount = !anyAmount && units ? usdcText(units) : null
    const message = !anyAmount && fiat !== null ? formatMoney(fiat, currency) : null
    setPaid(null)
    setNote(null)
    setLate(false)
    setSale({
      account,
      currency,
      fiat: anyAmount ? null : fiat,
      link: buildPayLink({ amount, label: shop.trim() || null, message, recipient: profile.address }),
      startedAt: nowMs(),
      units: anyAmount ? null : units,
      until,
    })
  }

  const openAccount = async () => {
    setBusy(true)
    setNote({ text: `Approve opening your USDC account ${approveIn(profile.address)}.`, tone: 'info' })
    try {
      const { signature } = await signAndSendWithWallet(wallet, () => buildOpenUsdcAccount(profile.address), {
        sendSigned: (signed) => sendSignedTransaction(signed),
        signAs: profile.address,
        walletMaySend: wallet.chain === 'solana:mainnet',
      })
      const confirmation = await waitForConfirmation(signature)
      if (confirmation.state === 'failed') return setNote({ signature, text: confirmation.reason, tone: 'error' })
      setNote({ signature, text: 'Your USDC account is open. Customers can now pay with any token.', tone: 'ok' })
      void usdcAccount.refetch()
    } catch (error) {
      const described = describeError(error, 'The account was not opened. Nothing left your wallet.')
      setNote({
        text: described.message,
        tone: described.kind === 'cancelled' || described.kind === 'declined' ? 'info' : 'error',
      })
    } finally {
      setBusy(false)
    }
  }

  // ---------- Paid ----------
  if (sale && paid) {
    const fiatText = sale.fiat !== null ? formatMoney(sale.fiat, sale.currency) : `${usdcText(paid.units)} USDC`
    return (
      <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-6 px-5 pt-6 pb-12">
        <PaidPanel
          amount={fiatText}
          detail={`${usdcText(paid.units)} USDC arrived in ${profile.label ?? 'your wallet'}${paid.payer ? `, from ${shortAddress(paid.payer)}` : ''}.`}
          signature={paid.signature}
          title="Paid"
        />
        <Button
          onPress={() => {
            setSale(null)
            setPaid(null)
            setAmountText('')
          }}
          size="lg"
        >
          Start a new sale
        </Button>
      </ScrollView>
    )
  }

  // ---------- Waiting for the customer ----------
  if (sale) {
    const usdc = sale.units !== null ? `${usdcText(sale.units)} USDC` : null
    return (
      <ScrollView className="flex-1 bg-background" contentContainerClassName="items-center gap-6 px-5 pt-6 pb-12">
        <View className="items-center gap-1">
          {shop.trim() ? <Text className="text-base text-muted">{shop.trim()}</Text> : null}
          <Text
            className="font-bold text-foreground"
            style={[NUMERIC, { fontSize: 44, letterSpacing: -1, lineHeight: 52 }]}
          >
            {sale.fiat !== null ? formatMoney(sale.fiat, sale.currency) : 'Any amount'}
          </Text>
          <Text className="text-base text-muted" style={NUMERIC}>
            {usdc ? `${usdc} on Solana` : 'The customer types the amount'}
          </Text>
        </View>
        <View className="rounded-3xl bg-white p-4">
          <QRCode backgroundColor="#FFFFFF" color="#0A0A0A" size={240} value={sale.link} />
        </View>
        <View className="w-full flex-row items-center justify-center gap-3 rounded-3xl bg-surface p-4">
          {late ? null : <ActivityIndicator color={tintColor} />}
          <Text className="flex-1 text-sm leading-5 text-foreground">
            {late
              ? 'No payment yet after 20 minutes, so Mintseer stopped checking.'
              : 'Waiting for the payment. Mintseer checks Solana every few seconds.'}
          </Text>
        </View>
        {late ? (
          <Button
            className="w-full"
            onPress={() => {
              setLate(false)
              setSale({ ...sale, startedAt: nowMs() })
            }}
            size="lg"
            variant="secondary"
          >
            Check again
          </Button>
        ) : null}
        <Text className="text-center text-sm leading-5 text-muted">
          The customer scans this with Mintseer to pay with any token, or with any Solana Pay wallet to pay in USDC.
        </Text>
        <View className="w-full flex-row gap-3">
          <IconButton
            className="flex-1"
            icon="copy-outline"
            label="Copy link"
            onPress={async () => {
              await Clipboard.setStringAsync(sale.link)
              void Haptics.selectionAsync()
              setNote({ text: 'Payment link copied.', tone: 'ok' })
            }}
            variant="secondary"
          />
          <IconButton
            className="flex-1"
            icon="share-social-outline"
            label="Share"
            onPress={() => void Share.share({ message: sale.link })}
            variant="secondary"
          />
        </View>
        {sale.units === null ? (
          <PayNote
            text="Tap to pay with NFC: write this link to an NFC sticker with any NFC writer app and put it on your counter. A customer taps it with their phone and Mintseer opens the payment."
            tone="info"
          />
        ) : null}
        {note ? <PayNote signature={note.signature} text={note.text} tone={note.tone} /> : null}
        <Button className="w-full" onPress={() => setSale(null)} size="lg" variant="tertiary">
          Cancel this sale
        </Button>
      </ScrollView>
    )
  }

  // ---------- Entering the price ----------
  const accountMissing = usdcAccount.data?.state === 'missing'
  const accountFrozen = usdcAccount.data?.state === 'frozen'
  const canSign = signer.address === profile.address
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-6 px-5 pt-4 pb-12"
      keyboardShouldPersistTaps="handled"
    >
      <View className="gap-1">
        <Text className="text-base leading-6 text-muted">
          Type the price in your currency. Your customer pays with any Solana token, and you receive USDC.
        </Text>
      </View>

      <View className="gap-4 rounded-3xl bg-surface p-5">
        <View className="gap-2">
          <Text className="text-sm font-medium text-foreground">Price in {currency.toUpperCase()}</Text>
          <TextInput
            accessibilityLabel={`Price in ${currency.toUpperCase()}`}
            className="min-h-16 rounded-2xl bg-background px-4 text-[33px] font-semibold text-foreground"
            inputMode="decimal"
            keyboardType="decimal-pad"
            onChangeText={setAmountText}
            placeholder="0"
            placeholderTextColor={mutedColor}
            selectionColor={tintColor}
            style={NUMERIC}
            value={amountText}
          />
          <Text className="text-sm leading-5 text-muted" style={NUMERIC}>
            {price.isPending
              ? 'Getting the USDC price from CoinGecko...'
              : price.isError
                ? friendlyError(price.error, 'No USDC price right now. Try again in a moment.')
                : units
                  ? `The customer pays ${usdcText(units)} USDC. 1 USDC = ${formatRate(price.data!, currency)} (CoinGecko).`
                  : `1 USDC = ${formatRate(price.data!, currency)} (CoinGecko).`}
          </Text>
          {tooBig ? (
            <Text className="text-sm text-fail">
              One payment can be at most {MAX_PAYMENT_USDC.toLocaleString('en-US')} USDC.
            </Text>
          ) : null}
        </View>
        <View className="gap-2">
          <Text className="text-sm font-medium text-foreground">Name the customer sees (optional)</Text>
          <TextInput
            accessibilityLabel="Shop name shown to the customer"
            className="min-h-12 rounded-2xl bg-background px-4 text-base text-foreground"
            maxLength={40}
            onChangeText={(v) => {
              setShop(v)
              storage.set('shop', v)
            }}
            placeholder="For example: Warung Sari"
            placeholderTextColor={mutedColor}
            selectionColor={tintColor}
            value={shop}
          />
        </View>
      </View>

      {accountFrozen ? (
        <PayNote
          text="Circle, the company behind USDC, has frozen this wallet's USDC account, so it cannot receive payments. Pick another wallet on the Wallet tab."
          tone="error"
        />
      ) : null}

      {accountMissing ? (
        <View className="gap-3">
          <PayNote
            text="This wallet has no USDC account yet. A customer paying in USDC opens it for you. To accept other tokens too, open it once (a small refundable deposit in SOL)."
            tone="caution"
          />
          {canSign ? (
            <Button isDisabled={busy} onPress={() => void openAccount()} size="lg" variant="secondary">
              {busy ? 'Waiting for your wallet...' : 'Open my USDC account'}
            </Button>
          ) : null}
        </View>
      ) : null}

      <Button
        isDisabled={!units || tooBig || price.isPending || accountFrozen}
        onPress={() => void start(false)}
        size="lg"
      >
        Show payment QR
      </Button>
      <Button isDisabled={accountFrozen} onPress={() => void start(true)} size="lg" variant="secondary">
        Show counter QR for any amount
      </Button>

      {note ? <PayNote signature={note.signature} text={note.text} tone={note.tone} /> : null}

      <Text className="text-xs leading-5 text-muted">
        Money goes to {profile.label ?? 'your wallet'} ({shortAddress(profile.address)}), the wallet shown on the Wallet
        tab. Change currency in Settings. Payments settle in USDC on Solana mainnet. Prices provided by CoinGecko.
      </Text>
    </ScrollView>
  )
}
