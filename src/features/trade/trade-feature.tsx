import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import { Button } from 'heroui-native/button'
import { Skeleton } from 'heroui-native/skeleton'
import { type ComponentRef, useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { apiGet } from '@/features/api/api-client'
import type { CgDocument, CgTokenAttributes } from '@/features/scan/data-access/coingecko-types'
import { WSOL_MINT } from '@/features/scan/data-access/fetch-token-facts'
import { formatPercent, formatPrice, shortAddress, toNumber } from '@/features/scan/util/format'
import { openLink, ScanUiDivider, ScanUiSection, ScanUiStatRow } from '@/features/scan/ui/scan-ui-section'
import { MONO, NUMERIC } from '@/features/scan/ui/scan-ui-tokens'
import { logEvent } from '@/features/settings/data-access/app-store'
import { describeError, errorForLog, friendlyError, PlainError } from '@/features/shell/data-access/friendly-error'
import { signAndSendWithWallet, useSigningWallet } from '@/features/wallet/data-access/wallet-session'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { TokenLogo } from '@/features/shell/ui/token-logo'

import {
  buildSwapTransaction,
  fromBaseUnits,
  getQuote,
  getSolBalance,
  getTokenBalance,
  sendSignedTransaction,
  swapProblem,
  toBaseUnits,
} from './data-access/swap'
import { Text, TextInput } from '@/features/shell/ui/text'

type Side = 'buy' | 'sell'
const SOL_PRESETS = ['0.05', '0.1', '0.5', '1']

function useToken(mint: string) {
  return useQuery({
    queryFn: async () => {
      const doc = await apiGet<CgDocument<CgTokenAttributes>>(`/v1/cg/onchain/networks/solana/tokens/${mint}`)
      const a = doc?.data?.attributes
      if (!a) throw new Error('Token not found')
      return { decimals: a.decimals, image: a.image_url, name: a.name, price: toNumber(a.price_usd), symbol: a.symbol }
    },
    queryKey: ['trade-token', mint],
    staleTime: 60_000,
  })
}

function useDebounced<T>(value: T, ms: number) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return debounced
}

export function TradeFeature({ initialSide = 'buy', mint }: { mint: string; initialSide?: Side }) {
  const wallet = useMobileWallet()
  // The wallet that signs: the one on the Wallet tab when the wallet app approved it, else the connected account.
  const signer = useSigningWallet(wallet)
  const account = signer.address ? { address: signer.address } : null
  const { mutedColor, tintColor } = useTheme()
  const token = useToken(mint)
  const [side, setSide] = useState<Side>(initialSide)
  const [amount, setAmount] = useState('0.1')
  const [status, setStatus] = useState<{ tone: 'error' | 'ok' | 'info'; text: string; signature?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const debounced = useDebounced(amount, 450)
  // The result of a swap shows under the button; the screen scrolls to it so it is never missed.
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  useEffect(() => {
    if (status) setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 60)
  }, [status])

  const t = token.data
  const inMint = side === 'buy' ? WSOL_MINT : mint
  const outMint = side === 'buy' ? mint : WSOL_MINT
  const inDecimals = side === 'buy' ? 9 : (t?.decimals ?? 9)
  const outDecimals = side === 'buy' ? (t?.decimals ?? 9) : 9
  const units = t ? toBaseUnits(debounced, inDecimals) : null

  const quote = useQuery({
    enabled: Boolean(t && units),
    queryFn: () => getQuote(inMint, outMint, units!),
    queryKey: ['quote', inMint, outMint, units?.toString()],
    refetchInterval: 20_000,
    retry: false,
  })

  const balance = useQuery({
    enabled: Boolean(account && t),
    queryFn: () => (side === 'buy' ? getSolBalance(account!.address) : getTokenBalance(account!.address, mint)),
    queryKey: ['trade-balance', account?.address, side, mint],
    staleTime: 15_000,
  })

  const q = quote.data
  const outAmount = q ? fromBaseUnits(q.outAmount, outDecimals) : null
  const minOut = q ? fromBaseUnits(q.otherAmountThreshold, outDecimals) : null
  const impact = q ? (toNumber(q.priceImpactPct) ?? 0) * 100 : null
  const route = q?.routePlan
    ?.map((r) => r.swapInfo?.label)
    .filter(Boolean)
    .join(', ')
  const inSymbol = side === 'buy' ? 'SOL' : (t?.symbol ?? '')
  const outSymbol = side === 'buy' ? (t?.symbol ?? '') : 'SOL'

  const swap = async () => {
    if (!q || !t) return
    const paying = Number(amount.replace(',', '.'))
    if (!Number.isFinite(paying) || paying <= 0) return setStatus({ text: 'Enter an amount above zero.', tone: 'error' })
    setBusy(true)
    setStatus({ text: 'Checking your balance...', tone: 'info' })
    // Stops a swap that cannot work before the wallet opens, with the reason in plain words.
    const check = async (owner: string) => {
      const problem = await swapProblem({ amount: paying, mint, owner, side, symbol: t.symbol })
      if (problem) throw new PlainError(problem)
      setStatus({ text: 'Building the swap. Approve it in your wallet app.', tone: 'info' })
    }
    try {
      // Known wallet: checked and built first, so the wallet app only opens to approve. First connection: connect,
      // check and build in the same visit.
      const prebuilt = signer.address
        ? await check(signer.address).then(() => buildSwapTransaction(q, signer.address!))
        : null
      if (!prebuilt) setStatus({ text: 'Connect your wallet app. It then asks you to approve the swap.', tone: 'info' })
      const { signature } = await signAndSendWithWallet(
        wallet,
        async (account) => {
          if (prebuilt) return prebuilt
          await check(account.address)
          return buildSwapTransaction(q, account.address)
        },
        {
          // Swaps are on mainnet; the wallet sends them itself only when it was connected for mainnet.
          sendSigned: (signed) => {
            setStatus({ text: 'Signed. Sending to Solana...', tone: 'info' })
            return sendSignedTransaction(signed)
          },
          signAs: signer.address,
          walletMaySend: wallet.chain === 'solana:mainnet',
        },
      )
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
      logEvent(
        'trade',
        `${side === 'buy' ? 'Bought' : 'Sold'} ${t?.symbol}`,
        `${amount} ${inSymbol} for about ${outAmount?.toLocaleString('en-US')} ${outSymbol}`,
      )
      setStatus({ signature, text: 'Swap sent. It confirms in a few seconds.', tone: 'ok' })
      void balance.refetch()
    } catch (error) {
      const { kind, message } = describeError(error, 'The swap did not go through. Nothing left your wallet.')
      if (kind === 'cancelled' || kind === 'declined') {
        setStatus({ text: message, tone: 'info' })
      } else {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined)
        logEvent('error', `Swap failed for ${t.symbol}`, errorForLog(error, message))
        setStatus({ text: message, tone: 'error' })
      }
    } finally {
      setBusy(false)
    }
  }

  if (token.isPending) {
    return (
      <View className="flex-1 gap-4 bg-background p-4">
        <Skeleton className="h-14 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </View>
    )
  }
  if (!t) {
    return (
      <View className="flex-1 bg-background p-4">
        <Text className="text-base text-foreground">
          This token could not be loaded, so it cannot be traded here.
        </Text>
      </View>
    )
  }

  return (
    <ScrollView
      ref={scroll}
      className="flex-1 bg-background"
      contentContainerClassName="gap-6 px-4 pt-4 pb-10"
      keyboardShouldPersistTaps="handled"
    >
      <View className="flex-row items-center gap-3">
        <TokenLogo mint={mint} size={48} symbol={t.symbol} uri={t.image} />
        <View className="flex-1">
          <Text className="text-[23px] font-semibold text-foreground">{t.name}</Text>
          <Text className="text-sm text-muted" style={NUMERIC}>
            {t.symbol} · {formatPrice(t.price)}
          </Text>
        </View>
      </View>

      <View
        accessibilityRole="tablist"
        className="flex-row rounded-full bg-surface p-1"
      >
        {(['buy', 'sell'] as const).map((s) => {
          const selected = s === side
          return (
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              className={`min-h-11 flex-1 items-center justify-center rounded-md ${selected ? (s === 'buy' ? 'bg-pass' : 'bg-fail') : ''}`}
              key={s}
              onPress={() => {
                setSide(s)
                setAmount(s === 'buy' ? '0.1' : '')
                setStatus(null)
              }}
            >
              <Text
                className={`text-base font-semibold ${selected ? 'text-accent-foreground' : 'text-muted'}`}
              >
                {s === 'buy' ? `Buy ${t.symbol}` : `Sell ${t.symbol}`}
              </Text>
            </Pressable>
          )
        })}
      </View>

      <View className="gap-2">
        <View className="flex-row items-center justify-between">
          <Text className="text-sm font-medium text-foreground">You pay ({inSymbol})</Text>
          {account ? (
            <Pressable
              accessibilityRole="button"
              className="min-h-10 justify-center"
              disabled={!balance.data}
              onPress={() =>
                balance.data &&
                setAmount(String(side === 'buy' ? Math.max(0, balance.data - 0.01).toFixed(4) : balance.data))
              }
            >
              <Text className="text-sm text-brand" style={NUMERIC}>
                {balance.isPending
                  ? 'Balance...'
                  : `Balance ${balance.data?.toLocaleString('en-US', { maximumFractionDigits: 4 }) ?? '0'} · Max`}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <TextInput
          accessibilityLabel={`Amount of ${inSymbol} to pay`}
          className="min-h-14 rounded-2xl bg-surface px-4 text-[23px] text-foreground"
          inputMode="decimal"
          keyboardType="decimal-pad"
          onChangeText={(v) => {
            setAmount(v)
            setStatus(null)
          }}
          placeholder="0.0"
          placeholderTextColor={mutedColor}
          selectionColor={tintColor}
          style={NUMERIC}
          value={amount}
        />
        {side === 'buy' ? (
          <View className="flex-row gap-2">
            {SOL_PRESETS.map((p) => (
              <Pressable
                accessibilityRole="button"
                className={`min-h-10 flex-1 items-center justify-center rounded-md border ${amount === p ? 'border-brand' : 'border-border'}`}
                key={p}
                onPress={() => setAmount(p)}
              >
                <Text className="text-sm text-foreground">{p} SOL</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>

      {account ? (
        <Text className="-mt-2 text-xs leading-5 text-muted">
          From {signer.label ?? 'your wallet'} ({shortAddress(account.address)})
          {signer.differs && signer.shown
            ? `. Your wallet app signs with this one, not ${signer.shown.label} (${shortAddress(signer.shown.address)}) shown on the Wallet tab.`
            : ''}
        </Text>
      ) : null}

      <ScanUiSection title="You get">
        {quote.isFetching && !q ? (
          <View className="gap-3 p-4">
            <Skeleton className="h-8 w-48 rounded-md" />
            <Skeleton className="h-4 w-full rounded-md" />
          </View>
        ) : quote.isError && !q ? (
          <View className="gap-3 p-4">
            <Text className="text-sm leading-5 text-fail">
              {friendlyError(quote.error, 'No price for this swap right now. Try again in a moment.')}
            </Text>
            <Pressable
              accessibilityRole="button"
              className="min-h-11 self-start justify-center rounded-full bg-surface-secondary px-5"
              onPress={() => void quote.refetch()}
            >
              <Text className="text-sm font-semibold text-foreground">Try again</Text>
            </Pressable>
          </View>
        ) : q && outAmount !== null ? (
          <>
            <View className="gap-1 px-4 pt-4 pb-2">
              <Text
                className="text-[33px] font-semibold text-foreground"
                numberOfLines={1}
                style={NUMERIC}
              >
                {outAmount.toLocaleString('en-US', { maximumFractionDigits: outAmount < 1 ? 6 : 2 })} {outSymbol}
              </Text>
              {quote.isFetching ? (
                <Text className="text-xs text-muted">Refreshing quote...</Text>
              ) : quote.isError ? (
                // A failed refresh keeps the last good quote on screen; the swap re-checks it before signing.
                <Text className="text-xs text-muted">Could not refresh the price just now. Showing the last quote.</Text>
              ) : null}
            </View>
            <ScanUiDivider />
            <ScanUiStatRow
              label="At least, after slippage"
              value={`${minOut?.toLocaleString('en-US', { maximumFractionDigits: 6 })} ${outSymbol}`}
            />
            <ScanUiDivider />
            <ScanUiStatRow
              label="Price impact"
              value={formatPercent(impact, 2)}
              valueClassName={`text-right text-base font-medium ${impact !== null && impact >= 3 ? 'text-fail' : 'text-foreground'}`}
            />
            <ScanUiDivider />
            <ScanUiStatRow label="Slippage limit" value={formatPercent(q.slippageBps / 100, 1)} />
            {route ? (
              <>
                <ScanUiDivider />
                <ScanUiStatRow label="Route" value={route} />
              </>
            ) : null}
          </>
        ) : (
          <Text className="p-4 text-sm text-muted">Enter an amount to see a quote.</Text>
        )}
      </ScanUiSection>

      <Button
        isDisabled={!q || busy}
        onPress={() => void swap()}
        size="lg"
        variant={side === 'buy' ? 'primary' : 'danger'}
      >
        {busy
          ? 'Waiting for your wallet...'
          : account
            ? `${side === 'buy' ? 'Buy' : 'Sell'} with wallet`
            : 'Connect wallet and swap'}
      </Button>

      {status ? (
        <View
          accessibilityLiveRegion="polite"
          className={`gap-2 rounded-3xl p-4 ${status.tone === 'error' ? 'bg-fail/10' : status.tone === 'ok' ? 'bg-pass/10' : 'bg-surface'}`}
        >
          <Text className="text-sm leading-5 text-foreground">{status.text}</Text>
          {status.signature ? (
            <Text
              className="text-sm text-brand"
              onPress={() => openLink(`https://solscan.io/tx/${status.signature}`)}
              style={MONO}
            >
              View on Solscan
            </Text>
          ) : null}
        </View>
      ) : null}

      <Text className="text-xs leading-5 text-muted">
        Swaps run on Solana mainnet through Jupiter. Your wallet signs; Mintseer never holds your keys. Prices provided
        by CoinGecko.
      </Text>
    </ScrollView>
  )
}
