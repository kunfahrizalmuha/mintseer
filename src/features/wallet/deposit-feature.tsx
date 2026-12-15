import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { type Href, useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useState } from 'react'
import { ActivityIndicator, Linking, Pressable, ScrollView, View } from 'react-native'

import { apiGet } from '@/features/api/api-client'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { parseFiatInput } from '@/features/pay/data-access/solana-pay'
import { shortAddress } from '@/features/scan/util/format'
import { MONO, NUMERIC } from '@/features/scan/ui/scan-ui-tokens'
import { logEvent, useProfiles, useSettings } from '@/features/settings/data-access/app-store'
import { describeError } from '@/features/shell/data-access/friendly-error'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { IconButton } from '@/features/shell/ui/icon-button'
import { Text, TextInput } from '@/features/shell/ui/text'

// Add money to the wallet on screen, in three ways. None needs a partner contract or key.
// 1. Card or Google Pay through MoonPay. Without a key, buy.moonpay.com opens MoonPay's own checkout with the coin,
//    the currency and the amount from the link; the buyer signs in to MoonPay and pastes the address, which Mintseer
//    copies first (MoonPay only trusts an address in the link when a partner signs it). With a MoonPay key on the
//    server, the link is signed and the address arrives filled in. Prices and minimums need a key, so MoonPay shows
//    them itself. The page opens in a Chrome Custom Tab: Google Pay is switched off inside a WebView.
// 2. Receive: the QR code or the copied address, from another wallet or an exchange.
// 3. An exchange. Indonesia: Pintu, Indodax, Tokocrypto (rupiah by bank transfer, QRIS or e-wallet). Binance,
//    Coinbase and OKX are blocked there. Other countries: Coinbase and Binance. Opened in the phone's browser so the
//    exchange's own app takes over when it is installed.

const PARTNERS: Record<string, { name: string; note: string }> = {
  moonpay: { name: 'MoonPay', note: 'Card, Apple Pay, Google Pay or bank transfer' },
  ramp: { name: 'Ramp', note: 'Card, bank transfer or local payment methods' },
}

type Region = 'id' | 'other'

type Place = { name: string; note: string; url: string; paste: string }

// Public pages only: no key, no referral code, nothing Mintseer earns.
const PLACES: Record<Region, Place[]> = {
  id: [
    {
      name: 'Pintu',
      note: 'Bank transfer, QRIS, GoPay, OVO or DANA',
      paste: 'In Pintu: buy SOL, tap Send, pick the Solana network and paste.',
      url: 'https://pintu.co.id/',
    },
    {
      name: 'Indodax',
      note: 'Bank transfer and more',
      paste: 'In Indodax: buy SOL, tap Withdraw, pick the Solana network and paste.',
      url: 'https://indodax.com/',
    },
    {
      name: 'Tokocrypto',
      note: 'Bank transfer and more',
      paste: 'In Tokocrypto: buy SOL, tap Withdraw, pick the Solana network and paste.',
      url: 'https://www.tokocrypto.com/',
    },
  ],
  other: [
    {
      name: 'Coinbase',
      note: 'Bank or card',
      paste: 'In Coinbase: buy SOL, tap Send, pick the Solana network and paste.',
      url: 'https://www.coinbase.com/',
    },
    {
      name: 'Binance',
      note: 'Bank, card or P2P',
      paste: 'In Binance: buy SOL, tap Withdraw, pick the Solana network and paste.',
      url: 'https://www.binance.com/',
    },
  ],
}

const INDONESIA_ZONES = ['Asia/Jakarta', 'Asia/Pontianak', 'Asia/Makassar', 'Asia/Jayapura']

// A first guess only; the user can switch. Rupiah as the display currency, or a phone clock set to Indonesia.
function guessRegion(currency: string): Region {
  if (currency === 'idr') return 'id'
  try {
    return INDONESIA_ZONES.includes(Intl.DateTimeFormat().resolvedOptions().timeZone) ? 'id' : 'other'
  } catch {
    return 'other'
  }
}

// "300000", "300.000" and "300,000" all mean three hundred thousand; "12.50" keeps its cents.
function parseAmount(text: string): number | null {
  const clean = text.replace(/\s/g, '')
  if (/^\d{1,3}([.,]\d{3})+$/.test(clean)) return Number(clean.replace(/[.,]/g, '')) || null
  return parseFiatInput(clean)
}

function moonPayLink(asset: 'sol' | 'usdc', currency: string, amount: number | null): string {
  const params: [string, string][] = [
    ['currencyCode', asset === 'sol' ? 'sol' : 'usdc_sol'],
    ['baseCurrencyCode', currency],
  ]
  if (amount) params.push(['baseCurrencyAmount', String(amount)])
  return `https://buy.moonpay.com/?${params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`
}

// A Custom Tab stays inside Mintseer, shares the Chrome sign-in and supports Google Pay; the phone's browser is the
// fallback when no browser offers Custom Tabs.
async function openInTab(url: string) {
  try {
    await WebBrowser.openBrowserAsync(url, { enableBarCollapsing: true, showTitle: true })
  } catch {
    await Linking.openURL(url)
  }
}

function NoteLine({ text, tone }: { text: string; tone: 'ok' | 'error' }) {
  return (
    <Text
      accessibilityLiveRegion="polite"
      className={`text-sm leading-5 ${tone === 'error' ? 'text-fail' : 'text-pass'}`}
    >
      {text}
    </Text>
  )
}

function Card({
  children,
  icon,
  title,
}: {
  children: React.ReactNode
  icon: React.ComponentProps<typeof Ionicons>['name']
  title: string
}) {
  const { tintColor } = useTheme()
  return (
    <View className="gap-4 rounded-3xl bg-surface p-5">
      <View className="flex-row items-center gap-3">
        <View className="h-10 w-10 items-center justify-center rounded-full bg-brand/10">
          <Ionicons color={tintColor} name={icon} size={20} />
        </View>
        <Text accessibilityRole="header" className="flex-1 text-[19px] font-semibold text-foreground">
          {title}
        </Text>
      </View>
      {children}
    </View>
  )
}

function Segment<T extends string>({
  onChange,
  options,
  value,
}: {
  onChange: (value: T) => void
  options: { id: T; label: string }[]
  value: T
}) {
  return (
    <View accessibilityRole="tablist" className="flex-row rounded-full bg-background p-1">
      {options.map((o) => (
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: value === o.id }}
          className={`min-h-11 flex-1 items-center justify-center rounded-full px-2 ${value === o.id ? 'bg-accent' : ''}`}
          key={o.id}
          onPress={() => onChange(o.id)}
        >
          <Text className={`text-sm font-medium ${value === o.id ? 'text-accent-foreground' : 'text-foreground'}`}>
            {o.label}
          </Text>
        </Pressable>
      ))}
    </View>
  )
}

function PlaceRow({
  busy,
  disabled,
  hint,
  label,
  note,
  onPress,
}: {
  busy?: boolean
  disabled?: boolean
  hint: string
  label: string
  note: string
  onPress: () => void
}) {
  const { foregroundColor, tintColor } = useTheme()
  return (
    <Pressable
      accessibilityHint={hint}
      accessibilityRole="button"
      className="min-h-16 flex-row items-center gap-3 rounded-2xl bg-background px-4 py-3"
      disabled={disabled}
      onPress={onPress}
    >
      <View className="flex-1 gap-0.5">
        <Text className="text-base font-semibold text-foreground">{label}</Text>
        <Text className="text-sm text-muted">{note}</Text>
      </View>
      {busy ? (
        <ActivityIndicator color={tintColor} />
      ) : (
        <Ionicons color={foregroundColor} name="open-outline" size={20} />
      )}
    </Pressable>
  )
}

export function DepositFeature() {
  const router = useRouter()
  const { active, items } = useProfiles()
  const { cluster } = useAppCluster()
  const settings = useSettings()
  const { mutedColor, tintColor } = useTheme()
  const profile = items.find((p) => p.address === active) ?? items[0]
  const [region, setRegion] = useState<Region>(() => guessRegion(settings.currency))
  const [asset, setAsset] = useState<'sol' | 'usdc'>('sol')
  const [amountText, setAmountText] = useState('')
  const [opening, setOpening] = useState<string | null>(null)
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error'; where: 'card' | 'copy' | 'buy' } | null>(null)

  // Card partners the server holds a key for. With a key the checkout gets the address filled in; without one the
  // public checkout still works. An older server without the route counts as none.
  const partners = useQuery({
    queryFn: async () =>
      (await apiGet<{ providers: string[] }>('/v1/onramp/providers', {}, { allowNotFound: true }))?.providers ?? [],
    queryKey: ['onramp-providers'],
    staleTime: 10 * 60_000,
  })

  if (!profile) {
    return (
      <View className="flex-1 gap-4 bg-background p-5">
        <Text className="text-base leading-6 text-foreground">
          Create or connect a wallet first, then add money to it.
        </Text>
        <IconButton
          icon="add-circle-outline"
          label="Create a wallet"
          onPress={() => router.replace('/wallet/create' as Href)}
        />
      </View>
    )
  }

  const currency = settings.currency
  const amount = parseAmount(amountText)
  const amountInvalid = amountText.trim() !== '' && amount === null
  const keyed = partners.data ?? []
  const moonPaySigned = keyed.includes('moonpay')
  // Ramp does not serve Indonesia, so its signed checkout only shows for other countries.
  const rampSigned = keyed.includes('ramp') && region === 'other'

  const copyAddress = async () => {
    await Clipboard.setStringAsync(profile.address)
    void Haptics.selectionAsync().catch(() => undefined)
    setNote({ text: 'Address copied. Paste it in the other wallet or the exchange.', tone: 'ok', where: 'copy' })
  }

  const signedLink = async (provider: string) => {
    const query: Record<string, string> = { address: profile.address, asset, fiat: currency, provider }
    if (amount) query.amount = String(amount)
    const result = await apiGet<{ url: string }>('/v1/onramp/url', query)
    if (!result?.url) throw new Error('no url')
    return result.url
  }

  const buyWithCard = async (provider: 'moonpay' | 'ramp') => {
    setOpening(provider)
    setNote(null)
    try {
      const signed = provider === 'ramp' || moonPaySigned
      let url: string
      if (signed) {
        url = await signedLink(provider)
        setNote({ text: `Your address is filled in on ${PARTNERS[provider].name}.`, tone: 'ok', where: 'card' })
      } else {
        await Clipboard.setStringAsync(profile.address)
        void Haptics.selectionAsync().catch(() => undefined)
        url = moonPayLink(asset, currency, amount)
        setNote({
          text: 'Address copied. When MoonPay asks for your wallet address, paste it.',
          tone: 'ok',
          where: 'card',
        })
      }
      logEvent(
        'wallet',
        `Opened ${PARTNERS[provider].name} to buy ${asset.toUpperCase()}`,
        shortAddress(profile.address),
      )
      await openInTab(url)
    } catch (error) {
      setNote({
        text: describeError(error, 'The payment page did not open. Check your internet and try again.').message,
        tone: 'error',
        where: 'card',
      })
    } finally {
      setOpening(null)
    }
  }

  // Copy first, so the address is ready to paste when the exchange asks where to send.
  const openPlace = async (place: Place) => {
    try {
      await Clipboard.setStringAsync(profile.address)
      void Haptics.selectionAsync().catch(() => undefined)
      setNote({ text: `Address copied. ${place.paste}`, tone: 'ok', where: 'buy' })
      logEvent('wallet', `Opened ${place.name} to add money`, shortAddress(profile.address))
      await Linking.openURL(place.url)
    } catch (error) {
      setNote({
        text: describeError(error, `${place.name} did not open. Check your internet and try again.`).message,
        tone: 'error',
        where: 'buy',
      })
    }
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-5 px-4 pt-4 pb-12"
      keyboardShouldPersistTaps="handled"
    >
      <View className="gap-1">
        <Text className="text-base leading-6 text-muted">Money goes to</Text>
        <Text className="text-base font-semibold text-foreground">
          {profile.label}{' '}
          <Text className="text-sm font-normal text-muted" style={MONO}>
            {shortAddress(profile.address)}
          </Text>
        </Text>
      </View>

      {profile.kind === 'watch' ? (
        <View className="gap-3 rounded-3xl bg-caution/15 p-4">
          <Text className="text-sm leading-5 text-foreground">
            This is a watch-only wallet. Money sent here goes to its owner, and you cannot spend it in Mintseer.
          </Text>
          <IconButton
            icon="swap-vertical-outline"
            label="Switch wallet"
            onPress={() => router.push('/wallet/profiles' as Href)}
            size="md"
            variant="secondary"
          />
        </View>
      ) : null}

      {cluster.id !== 'solana:mainnet' ? (
        <Text className="text-sm leading-5 text-muted">
          You are on {cluster.label ?? 'a test network'}. Money you buy arrives on the main Solana network: switch the
          network to Mainnet to see it.
        </Text>
      ) : null}

      <Card icon="card-outline" title="Buy with card or Google Pay">
        <Text className="text-sm leading-5 text-muted">
          MoonPay takes the payment and sends the coins to this wallet.
        </Text>
        <Segment
          onChange={setAsset}
          options={[
            { id: 'sol', label: 'Buy SOL' },
            { id: 'usdc', label: 'Buy USDC (dollar)' },
          ]}
          value={asset}
        />
        <View className="gap-2">
          <Text className="text-sm font-medium text-foreground">Amount in {currency.toUpperCase()} (optional)</Text>
          <TextInput
            accessibilityLabel={`Amount in ${currency.toUpperCase()}`}
            className="min-h-14 rounded-2xl bg-background px-4 text-[25px] font-semibold text-foreground"
            inputMode="decimal"
            keyboardType="decimal-pad"
            onChangeText={setAmountText}
            placeholder={currency === 'idr' ? '300000' : '50'}
            placeholderTextColor={mutedColor}
            selectionColor={tintColor}
            style={NUMERIC}
            value={amountText}
          />
          {amountInvalid ? (
            <Text className="text-sm text-fail">
              Type a number, like {currency === 'idr' ? '300000' : '50'}, or leave it empty.
            </Text>
          ) : null}
        </View>
        <IconButton
          icon="open-outline"
          isDisabled={amountInvalid || opening !== null}
          label={opening === 'moonpay' ? 'Opening MoonPay...' : 'Continue to MoonPay'}
          onPress={() => void buyWithCard('moonpay')}
        />
        {rampSigned ? (
          <PlaceRow
            busy={opening === 'ramp'}
            disabled={opening !== null}
            hint="Opens Ramp with your address already filled in"
            label="Continue with Ramp"
            note={PARTNERS.ramp.note}
            onPress={() => void buyWithCard('ramp')}
          />
        ) : null}
        {note?.where === 'card' ? <NoteLine text={note.text} tone={note.tone} /> : null}
        <Text className="text-sm leading-5 text-muted">
          {moonPaySigned
            ? 'Your address is filled in for you. '
            : 'MoonPay asks you to sign in. When it asks for a wallet address, paste yours: Mintseer copies it for you. '}
          MoonPay checks your ID the first time and shows the minimum and the fee before you pay. Mintseer never sees
          your card details.
        </Text>
      </Card>

      <Card icon="qr-code-outline" title="Receive crypto">
        <Text className="text-sm leading-5 text-muted">
          Send SOL or USDC here from another wallet or an exchange. Use the Solana network only.
        </Text>
        <IconButton
          icon="qr-code-outline"
          label="Show my QR code"
          onPress={() => router.push('/wallet/receive' as Href)}
          variant="secondary"
        />
        <IconButton
          icon="copy-outline"
          label="Copy my address"
          onPress={() => void copyAddress()}
          variant="secondary"
        />
        {note?.where === 'copy' ? <NoteLine text={note.text} tone={note.tone} /> : null}
      </Card>

      <Card icon="business-outline" title="Buy at an exchange">
        <Segment
          onChange={(r) => {
            setRegion(r)
            setNote(null)
          }}
          options={[
            { id: 'id', label: 'Indonesia' },
            { id: 'other', label: 'Other countries' },
          ]}
          value={region}
        />
        <Text className="text-sm leading-5 text-muted">
          {region === 'id'
            ? 'Pay in rupiah by bank transfer, QRIS or e-wallet, buy SOL or USDC, then send it to your address on the Solana network.'
            : 'Buy SOL or USDC at an exchange, then send it to your address on the Solana network.'}
        </Text>
        {PLACES[region].map((place) => (
          <PlaceRow
            hint={`Copies your address, then opens ${place.name}`}
            key={place.name}
            label={place.name}
            note={place.note}
            onPress={() => void openPlace(place)}
          />
        ))}
        {note?.where === 'buy' ? <NoteLine text={note.text} tone={note.tone} /> : null}
        <Text className="text-sm leading-5 text-muted">
          Tap a name: Mintseer copies your address and opens the site, or its app if you have it. These are separate
          companies; they check your ID the first time and show their fees. Mintseer earns nothing from them.
        </Text>
      </Card>

      <Text className="text-center text-xs leading-5" style={{ color: mutedColor }}>
        Your address works for every Solana token. Never send coins from another chain to it.
      </Text>
    </ScrollView>
  )
}
