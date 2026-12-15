import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getCompiledTransactionMessageDecoder, type Transaction } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { type Href, useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Skeleton } from 'heroui-native/skeleton'
import { useMemo, useState } from 'react'
import { Alert, Pressable, ScrollView, View } from 'react-native'

import { formatUsd, shortAddress } from '@/features/scan/util/format'
import { ScanUiAddress, ScanUiDivider, ScanUiSection, ScanUiStatRow } from '@/features/scan/ui/scan-ui-section'
import { NUMERIC } from '@/features/scan/ui/scan-ui-tokens'
import { logEvent, useSettings } from '@/features/settings/data-access/app-store'
import { describeError, errorForLog, friendlyError, PlainError } from '@/features/shell/data-access/friendly-error'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { TokenLogo } from '@/features/shell/ui/token-logo'
import { Text, TextInput } from '@/features/shell/ui/text'
import {
  buildSwapTransaction,
  fromBaseUnits,
  getQuote,
  getSolBalance,
  getTokenBalance,
  type JupQuote,
  sendSignedTransaction,
  SWAP_SOL_RESERVE,
  waitForConfirmation,
} from '@/features/trade/data-access/swap'
import { fetchWalletHoldings, type Holding, refreshWalletViews } from '@/features/wallet/data-access/wallet-chain'
import { approveIn, isLocalWallet } from '@/features/wallet/data-access/local-wallet'
import { connectOnce, signAndSendWithWallet, useSigningWallet } from '@/features/wallet/data-access/wallet-session'

import {
  buildUsdcPayment,
  fiatToUsdc,
  formatMoney,
  MAX_PAYMENT_USDC,
  mintDecimals,
  parseFiatInput,
  parsePayLink,
  payerUsdc,
  type PayRequest,
  USDC_MINT,
  usdcAccountOf,
  usdcAccountState,
  usdcText,
  usdcUnits,
  useUsdcPrice,
} from './data-access/solana-pay'
import { PaidPanel, PayNote, type Tone } from './pay-ui'

// Pay: the customer side of Tap to pay. A shop's QR code, an NFC sticker or a shared link opens this screen with a
// Solana Pay request in USDC. The customer picks any token they hold; Mintseer swaps exactly enough of it through
// Jupiter and the USDC goes straight to the shop in the same transaction, signed in the customer's own wallet.

const SHOWN_TOKENS = 10
// A token needs at least this much money in its pools, and at least 50 times the payment, to pay with it: a payment
// should never be the trade that moves a thin market.
const MIN_LIQUIDITY_USD = 5_000
const LIQUIDITY_MULTIPLE = 50

type Choice = { holding: Holding; ok: boolean; reason: string | null }

function reasonFor(h: Holding, needUsd: number, request: PayRequest, destinationState: string | null): string | null {
  const isUsdc = h.mint === USDC_MINT
  if (h.valueUsd === null || h.priceUsd === null) return 'No price for this token, so it cannot pay.'
  // USDC is compared by amount (its price can read a hair under $1); other tokens by value, with room for slippage.
  if (isUsdc ? h.amount < needUsd : h.valueUsd < needUsd * 1.03) {
    return `Not enough: ${isUsdc ? `${h.amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDC` : `worth ${formatUsd(h.valueUsd)}`}.`
  }
  if (isUsdc) return null
  if (request.references.length > 0)
    return 'This shop tracks payments in a way only a USDC payment can carry. Pay with USDC.'
  if (destinationState === 'missing')
    return 'The shop has no USDC account yet, so a swap cannot reach it. Pay with USDC.'
  if (
    !h.isNative &&
    h.reserveUsd !== null &&
    h.reserveUsd < Math.max(MIN_LIQUIDITY_USD, needUsd * LIQUIDITY_MULTIPLE)
  ) {
    return `Too little trading to pay with: ${formatUsd(h.reserveUsd)} in its pools.`
  }
  return null
}

// The swap must deliver to the shop's USDC account: checked in the bytes before the wallet opens.
function assertPaysShop(tx: Transaction, destination: string) {
  const message = getCompiledTransactionMessageDecoder().decode(tx.messageBytes) as unknown as {
    staticAccounts?: string[]
  }
  if (!(message.staticAccounts ?? []).includes(destination)) {
    throw new PlainError('This payment was not built to reach the shop, so Mintseer stopped it before signing.')
  }
}

export function PayFeature({ url }: { url?: string }) {
  const router = useRouter()
  const { mutedColor, tintColor } = useTheme()
  const [link, setLink] = useState(url ?? '')
  const [pasted, setPasted] = useState('')
  const parsed = useMemo(() => (link ? parsePayLink(link) : null), [link])

  if (!parsed) {
    return (
      <ScrollView
        className="flex-1 bg-background"
        contentContainerClassName="gap-6 px-5 pt-4 pb-12"
        keyboardShouldPersistTaps="handled"
      >
        <View className="gap-1">
          <Text accessibilityRole="header" className="text-[28px] font-bold leading-9 tracking-tight text-foreground">
            Pay with any token
          </Text>
          <Text className="text-base leading-6 text-muted">
            Scan the shop&apos;s QR code or tap its NFC sticker. You pick which token to pay with; the shop receives
            USDC.
          </Text>
        </View>
        <Button onPress={() => router.push('/camera')} size="lg">
          Scan payment QR
        </Button>
        <View className="gap-2">
          <Text className="text-sm font-medium text-foreground">Or paste a payment link</Text>
          <TextInput
            accessibilityLabel="Payment link"
            autoCapitalize="none"
            autoCorrect={false}
            className="min-h-12 rounded-2xl bg-surface px-4 text-base text-foreground"
            onChangeText={setPasted}
            onSubmitEditing={() => setLink(pasted.trim())}
            placeholder="solana:..."
            placeholderTextColor={mutedColor}
            selectionColor={tintColor}
            value={pasted}
          />
          <Button isDisabled={!pasted.trim()} onPress={() => setLink(pasted.trim())} size="lg" variant="secondary">
            Open payment
          </Button>
        </View>
        <Text className="text-xs leading-5 text-muted">
          To take a payment instead, open Get paid on the Wallet tab.
        </Text>
      </ScrollView>
    )
  }

  if (!parsed.ok) {
    const text =
      parsed.reason === 'sol'
        ? 'This link asks for SOL. Mintseer pays requests in USDC, so pay this one in your wallet app: copy the link, then paste or scan it there.'
        : parsed.reason === 'transaction-request'
          ? "This link asks the shop's server to build the payment. Pay it in your wallet app: copy the link, then paste or scan it there."
          : parsed.reason === 'bad-amount'
            ? `This link asks for an amount Mintseer will not pay: not a number, or more than ${MAX_PAYMENT_USDC.toLocaleString('en-US')} USDC.`
            : 'This is not a payment link Mintseer can pay. Ask the shop for its Mintseer or Solana Pay QR code.'
    return (
      <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-5 px-5 pt-6 pb-12">
        <PayNote text={text} tone="caution" />
        <Button
          onPress={async () => {
            await Clipboard.setStringAsync(link)
            void Haptics.selectionAsync()
          }}
          size="lg"
          variant="secondary"
        >
          Copy link
        </Button>
        <Button onPress={() => setLink('')} size="lg" variant="tertiary">
          Scan or paste another
        </Button>
      </ScrollView>
    )
  }

  return <PayRequestScreen key={parsed.request.link} onClear={() => setLink('')} request={parsed.request} />
}

function PayRequestScreen({ onClear, request }: { request: PayRequest; onClear: () => void }) {
  const router = useRouter()
  const wallet = useMobileWallet()
  const signer = useSigningWallet(wallet)
  const queryClient = useQueryClient()
  const { mutedColor, tintColor } = useTheme()
  const currency = useSettings().currency || 'usd'
  const price = useUsdcPrice(currency)
  const [amountText, setAmountText] = useState('')
  const [pick, setPick] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; tone: Tone; signature?: string } | null>(null)
  const [done, setDone] = useState<{ signature: string; paid: string } | null>(null)

  // The amount: fixed by the shop, or typed by the payer in their own currency (a counter sticker, a friend).
  const typedFiat = parseFiatInput(amountText)
  const units = request.amount
    ? usdcUnits(request.amount)
    : typedFiat !== null && price.data
      ? fiatToUsdc(typedFiat, price.data)
      : null
  const tooBig = units !== null && units > BigInt(MAX_PAYMENT_USDC) * 1_000_000n
  const usdc = units ? Number(units) / 1e6 : null
  const fiatValue = usdc !== null && price.data ? usdc * price.data : null
  const ownWallet = signer.address === request.recipient

  const destination = useQuery({
    queryFn: async () => {
      const account = await usdcAccountOf(request.recipient)
      return { account, state: await usdcAccountState(account) }
    },
    queryKey: ['pay-destination', request.recipient],
    staleTime: 30_000,
  })

  const holdings = useQuery({
    enabled: Boolean(signer.address),
    queryFn: () => fetchWalletHoldings(signer.address!),
    queryKey: ['wallet-holdings', signer.address],
    staleTime: 30_000,
  })

  const choices: Choice[] = useMemo(() => {
    if (!holdings.data || usdc === null) return []
    const list = holdings.data.holdings.filter((h) => h.valueUsd !== null).slice(0, SHOWN_TOKENS)
    // USDC first when it is there: it pays without a swap.
    list.sort((a, b) => Number(b.mint === USDC_MINT) - Number(a.mint === USDC_MINT))
    return list.map((h) => {
      const reason = reasonFor(h, usdc, request, destination.data?.state ?? null)
      return { holding: h, ok: reason === null, reason }
    })
  }, [holdings.data, usdc, request, destination.data?.state])

  const chosen = choices.find((c) => c.holding.mint === pick && c.ok) ?? choices.find((c) => c.ok) ?? null
  const payingUsdc = chosen?.holding.mint === USDC_MINT
  const slippageBps =
    chosen && !payingUsdc && !chosen.holding.isNative && (chosen.holding.reserveUsd ?? 0) < 2_000_000 ? 300 : 100

  const quote = useQuery({
    enabled: Boolean(chosen && !payingUsdc && units && !tooBig),
    queryFn: () => getQuote(chosen!.holding.mint, USDC_MINT, units!, slippageBps, 'ExactOut'),
    queryKey: ['pay-quote', chosen?.holding.mint, units?.toString(), slippageBps],
    refetchInterval: 15_000,
    retry: false,
  })

  // The token's decimals, read from Solana, turn the quote's base units into whole tokens.
  const decimals = useQuery({
    enabled: Boolean(chosen && !payingUsdc),
    queryFn: () =>
      mintDecimals(chosen!.holding.isNative ? 'So11111111111111111111111111111111111111112' : chosen!.holding.mint),
    queryKey: ['mint-decimals', chosen?.holding.mint],
    staleTime: Infinity,
  })
  const inTokens = (q: JupQuote, _h: Holding, field: 'inAmount' | 'otherAmountThreshold') =>
    fromBaseUnits(q[field], decimals.data ?? 9)

  const pay = async () => {
    if (!units || !chosen || !destination.data) return
    const h = chosen.holding
    const shopName = request.label ?? shortAddress(request.recipient)
    const amountWords = `${usdcText(units)} USDC${fiatValue !== null ? ` (${formatMoney(fiatValue, currency)})` : ''}`
    const q = payingUsdc ? null : ((await quote.refetch()).data ?? quote.data ?? null)
    if (!payingUsdc && !q)
      return setNote({ text: 'No price for this swap right now. Pick another token or try again.', tone: 'error' })
    const costWords = payingUsdc
      ? amountWords
      : `about ${inTokens(q!, h, 'inAmount').toLocaleString('en-US', { maximumFractionDigits: 6 })} ${h.symbol}`
    const go = await new Promise<boolean>((resolve) =>
      Alert.alert(
        `Pay ${shopName}?`,
        `${amountWords} to ${shortAddress(request.recipient)}. You pay ${costWords}. ${isLocalWallet(signer.address) ? 'You approve it with your phone lock' : 'Your wallet app shows the transaction'} before anything is sent.`,
        [
          { onPress: () => resolve(false), style: 'cancel', text: 'Cancel' },
          { onPress: () => resolve(true), text: 'Pay' },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      ),
    )
    if (!go) return
    setBusy(true)
    setNote({ text: 'Checking your balance...', tone: 'info' })

    // Stops a payment that cannot work before the wallet opens, with the reason in plain words.
    const check = async (owner: string) => {
      const sol = await getSolBalance(owner).catch(() => null)
      if (payingUsdc) {
        const have = await payerUsdc(owner)
        if (have.units < units)
          throw new PlainError(
            `This wallet holds ${usdcText(have.units)} USDC, less than the ${usdcText(units)} USDC asked.`,
          )
        const needSol = 0.0001 + (destination.data!.state === 'missing' ? 0.0021 : 0)
        if (sol !== null && sol < needSol)
          throw new PlainError(
            `Paying needs about ${needSol} SOL in the wallet for network fees. This wallet holds ${sol} SOL.`,
          )
        return have.account!
      }
      const most = BigInt(q!.otherAmountThreshold)
      if (h.isNative) {
        const needed = Number(most) / 1e9 + SWAP_SOL_RESERVE
        if (sol !== null && sol < needed)
          throw new PlainError(
            `This wallet holds ${sol.toLocaleString('en-US', { maximumFractionDigits: 6 })} SOL. Paying with SOL needs up to ${needed.toLocaleString('en-US', { maximumFractionDigits: 6 })} SOL including fees.`,
          )
      } else {
        const balance = await getTokenBalance(owner, h.mint).catch(() => null)
        const mostTokens = inTokens(q!, h, 'otherAmountThreshold')
        if (balance !== null && balance < mostTokens)
          throw new PlainError(
            `This wallet holds ${balance.toLocaleString('en-US', { maximumFractionDigits: 6 })} ${h.symbol}. With a price move it may take up to ${mostTokens.toLocaleString('en-US', { maximumFractionDigits: 6 })}.`,
          )
        if (sol !== null && sol < 0.003)
          throw new PlainError(
            `Paying with ${h.symbol} needs about 0.003 SOL in the wallet for network fees. This wallet holds ${sol} SOL.`,
          )
      }
      return null
    }

    const build = async (owner: string): Promise<Transaction> => {
      const source = await check(owner)
      setNote({ text: `Building the payment. Approve it ${approveIn(signer.address)}.`, tone: 'info' })
      if (payingUsdc) {
        return buildUsdcPayment({
          destination: destination.data!.account,
          memo: request.memo,
          openDestination: destination.data!.state === 'missing',
          payer: owner,
          recipient: request.recipient,
          references: request.references,
          source: source!,
          units,
        })
      }
      const tx = await buildSwapTransaction(q!, owner, { destinationTokenAccount: destination.data!.account })
      assertPaysShop(tx, destination.data!.account)
      return tx
    }

    try {
      const prebuilt = signer.address ? await build(signer.address) : null
      const { signature } = await signAndSendWithWallet(
        wallet,
        (account) => (prebuilt ? Promise.resolve(prebuilt) : build(account.address)),
        {
          sendSigned: (signed) => {
            setNote({ text: 'Signed. Sending to Solana...', tone: 'info' })
            return sendSignedTransaction(signed)
          },
          signAs: signer.address,
          walletMaySend: wallet.chain === 'solana:mainnet',
        },
      )
      setNote({ signature, text: 'Sent. Waiting for Solana to confirm...', tone: 'info' })
      const confirmation = await waitForConfirmation(signature)
      if (confirmation.state === 'failed') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined)
        logEvent('error', `Payment to ${shopName} failed`, confirmation.reason)
        setNote({ signature, text: confirmation.reason.replace('The swap', 'The payment'), tone: 'error' })
        return
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
      logEvent('transfer', `Paid ${shopName}`, `${amountWords} with ${payingUsdc ? 'USDC' : h.symbol}`)
      setNote(null)
      setDone({ paid: amountWords, signature })
      refreshWalletViews(queryClient)
    } catch (error) {
      const described = describeError(error, 'The payment did not go through. Nothing left your wallet.')
      if (described.kind === 'cancelled' || described.kind === 'declined') {
        setNote({ text: described.message, tone: 'info' })
      } else {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined)
        logEvent('error', `Payment to ${shopName} failed`, errorForLog(error, described.message))
        setNote({ text: described.message, tone: 'error' })
      }
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-6 px-5 pt-6 pb-12">
        <PaidPanel
          amount={fiatValue !== null ? formatMoney(fiatValue, currency) : `${usdcText(units!)} USDC`}
          detail={`${done.paid} reached ${request.label ?? shortAddress(request.recipient)}. The shop's screen shows it as paid.`}
          signature={done.signature}
          title="You paid"
        />
        <Button onPress={() => router.navigate('/wallet' as Href)} size="lg">
          Back to wallet
        </Button>
      </ScrollView>
    )
  }

  const q = quote.data
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-6 px-5 pt-4 pb-12"
      keyboardShouldPersistTaps="handled"
    >
      <View className="items-center gap-1 rounded-3xl bg-surface px-5 py-6">
        <Text className="text-base text-muted">Pay {request.label ?? 'this wallet'}</Text>
        {request.amount ? (
          <>
            <Text
              className="font-bold text-foreground"
              style={[NUMERIC, { fontSize: 44, letterSpacing: -1, lineHeight: 52 }]}
            >
              {fiatValue !== null ? formatMoney(fiatValue, currency) : `${request.amount} USDC`}
            </Text>
            <Text className="text-base text-muted" style={NUMERIC}>
              {request.amount} USDC
            </Text>
          </>
        ) : (
          <View className="w-full gap-2 pt-2">
            <Text className="text-sm font-medium text-foreground">Amount in {currency.toUpperCase()}</Text>
            <TextInput
              accessibilityLabel={`Amount in ${currency.toUpperCase()}`}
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
            <Text className="text-sm text-muted" style={NUMERIC}>
              {units
                ? `The shop receives ${usdcText(units)} USDC.`
                : price.isError
                  ? friendlyError(price.error, 'No USDC price right now.')
                  : ' '}
            </Text>
          </View>
        )}
        {request.message ? (
          <Text className="pt-1 text-center text-sm leading-5 text-muted">{request.message}</Text>
        ) : null}
        <ScanUiAddress address={request.recipient} align="center" label="Copy shop address" />
      </View>

      {tooBig ? (
        <PayNote text={`One payment can be at most ${MAX_PAYMENT_USDC.toLocaleString('en-US')} USDC.`} tone="error" />
      ) : null}
      {ownWallet ? <PayNote text="This request pays the wallet you are paying from." tone="caution" /> : null}
      {destination.data?.state === 'frozen' ? (
        <PayNote
          text="Circle, the company behind USDC, has frozen this shop's USDC account, so it cannot receive a payment. Nothing was sent. Ask the shop for another payment code."
          tone="error"
        />
      ) : null}

      {!signer.address ? (
        <Button onPress={() => void connectOnce(wallet).catch(() => undefined)} size="lg">
          Connect wallet to pay
        </Button>
      ) : (
        <ScanUiSection title="Pay with">
          {holdings.isPending ? (
            <View className="gap-3 p-4">
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-12 w-full rounded-xl" />
            </View>
          ) : holdings.isError ? (
            <Text className="p-4 text-sm leading-5 text-fail">
              {friendlyError(holdings.error, 'Could not read this wallet. Try again.')}
            </Text>
          ) : usdc === null ? (
            <Text className="p-4 text-sm text-muted">Type the amount to see which tokens can pay it.</Text>
          ) : choices.length === 0 ? (
            <Text className="p-4 text-sm leading-5 text-muted">
              This wallet holds no priced tokens. Add SOL or USDC first.
            </Text>
          ) : (
            choices.map((c, i) => {
              const selected = chosen?.holding.mint === c.holding.mint
              return (
                <View key={c.holding.mint}>
                  {i > 0 ? <ScanUiDivider /> : null}
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ disabled: !c.ok, selected }}
                    className="min-h-16 flex-row items-center gap-3 px-4 py-3"
                    disabled={!c.ok}
                    onPress={() => setPick(c.holding.mint)}
                  >
                    <TokenLogo mint={c.holding.mint} size={36} symbol={c.holding.symbol} uri={c.holding.image} />
                    <View className="flex-1 gap-0.5">
                      <Text className={`text-base font-medium ${c.ok ? 'text-foreground' : 'text-muted'}`}>
                        {c.holding.symbol}
                      </Text>
                      <Text className="text-xs leading-4 text-muted">
                        {c.reason ?? `Worth ${formatUsd(c.holding.valueUsd)}`}
                      </Text>
                    </View>
                    {c.ok ? (
                      <Ionicons
                        color={selected ? tintColor : mutedColor}
                        name={selected ? 'radio-button-on' : 'radio-button-off'}
                        size={22}
                      />
                    ) : null}
                  </Pressable>
                </View>
              )
            })
          )}
        </ScanUiSection>
      )}

      {chosen && units && !tooBig ? (
        <ScanUiSection title="You pay">
          {payingUsdc ? (
            <ScanUiStatRow label="USDC, no swap" value={`${usdcText(units)} USDC`} />
          ) : quote.isPending ? (
            <View className="gap-3 p-4">
              <Skeleton className="h-6 w-48 rounded-md" />
            </View>
          ) : quote.isError || !q ? (
            <Text className="p-4 text-sm leading-5 text-fail">
              {friendlyError(quote.error, 'No swap route for this payment right now. Pick another token.')}
            </Text>
          ) : (
            <>
              <ScanUiStatRow
                label="About"
                value={`${inTokens(q, chosen.holding, 'inAmount').toLocaleString('en-US', { maximumFractionDigits: 6 })} ${chosen.holding.symbol}`}
              />
              <ScanUiDivider />
              <ScanUiStatRow
                label={`At most, if the price moves ${q.slippageBps / 100}%`}
                value={`${inTokens(q, chosen.holding, 'otherAmountThreshold').toLocaleString('en-US', { maximumFractionDigits: 6 })} ${chosen.holding.symbol}`}
              />
              <ScanUiDivider />
              <ScanUiStatRow label="The shop receives" value={`${usdcText(units)} USDC, exactly`} />
            </>
          )}
        </ScanUiSection>
      ) : null}

      <Button
        isDisabled={
          busy ||
          !units ||
          tooBig ||
          !chosen ||
          (!payingUsdc && (!q || decimals.data === undefined)) ||
          !destination.data ||
          destination.data.state === 'frozen'
        }
        onPress={() => void pay()}
        size="lg"
      >
        {busy
          ? 'Waiting for your wallet...'
          : `Pay ${fiatValue !== null ? formatMoney(fiatValue, currency) : units ? `${usdcText(units)} USDC` : ''}`.trim()}
      </Button>

      {note ? <PayNote signature={note.signature} text={note.text} tone={note.tone} /> : null}

      <Text className="text-xs leading-5 text-muted">
        Paid on Solana mainnet. Other tokens are swapped through Jupiter and the USDC goes straight to the shop in the
        same transaction. Your wallet signs; Mintseer never holds your keys. Prices provided by CoinGecko.
      </Text>
      <Text className="min-h-12 py-3 text-sm text-brand" onPress={onClear}>
        Scan or paste another payment
      </Text>
    </ScrollView>
  )
}
