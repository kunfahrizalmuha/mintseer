import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { type Href, useRouter } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, Linking, Pressable, ScrollView, View } from 'react-native'

import { apiGet } from '@/features/api/api-client'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { shortAddress } from '@/features/scan/util/format'
import { MONO } from '@/features/scan/ui/scan-ui-tokens'
import { logEvent, useProfiles, useSettings } from '@/features/settings/data-access/app-store'
import { describeError } from '@/features/shell/data-access/friendly-error'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { IconButton } from '@/features/shell/ui/icon-button'
import { Text } from '@/features/shell/ui/text'

// Add money to the wallet on screen. Everything here works without a partner contract or key:
// 1. Buy with money. Indonesia: a licensed rupiah exchange (Pintu, Indodax, Tokocrypto) that takes bank transfer,
//    QRIS or e-wallets; buy there and send on the Solana network. Card partners do not serve Indonesia (MoonPay
//    lists it as restricted, Ramp as unsupported) and the global exchanges are blocked there. Other countries:
//    MoonPay's public page for cards, or Coinbase and Binance. Each button copies the address, then opens the site
//    in the phone's browser, so the exchange's own app opens when it is installed.
//    When the Mintseer server holds a partner key, other countries get a signed checkout with the address filled in.
// 2. From another wallet: the QR code on the Receive screen, or the copied address.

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
      name: 'MoonPay',
      note: 'Card, Apple Pay or Google Pay',
      paste: 'On MoonPay: paste it where it asks for your SOL wallet address.',
      url: 'https://www.moonpay.com/buy/sol',
    },
    {
      name: 'Coinbase',
      note: 'Bank or card, then send on Solana',
      paste: 'In Coinbase: buy SOL, tap Send, pick the Solana network and paste.',
      url: 'https://www.coinbase.com/',
    },
    {
      name: 'Binance',
      note: 'Bank, card or P2P, then send on Solana',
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

function Step({ n, text }: { n: number; text: string }) {
  return (
    <View className="flex-row gap-3">
      <View className="h-7 w-7 items-center justify-center rounded-full bg-brand/15">
        <Text className="text-sm font-semibold text-brand">{n}</Text>
      </View>
      <Text className="flex-1 text-base leading-6 text-foreground">{text}</Text>
    </View>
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
  const { mutedColor } = useTheme()
  const profile = items.find((p) => p.address === active) ?? items[0]
  const [region, setRegion] = useState<Region>(() => guessRegion(settings.currency))
  const [asset, setAsset] = useState<'sol' | 'usdc'>('sol')
  const [opening, setOpening] = useState<string | null>(null)
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error'; where: 'buy' | 'copy' } | null>(null)

  // Card partners the server holds a key for. They fill the address in for the user; without them the public pages
  // below still work. An older server without the route counts as none.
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

  const copyAddress = async () => {
    await Clipboard.setStringAsync(profile.address)
    void Haptics.selectionAsync().catch(() => undefined)
    setNote({ text: 'Address copied. Paste it in the other wallet.', tone: 'ok', where: 'copy' })
  }

  // Copy first, so the address is ready to paste when the exchange or payment page asks where to send.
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

  const openPartner = async (provider: string) => {
    setOpening(provider)
    setNote(null)
    try {
      const result = await apiGet<{ url: string }>('/v1/onramp/url', {
        address: profile.address,
        asset,
        fiat: settings.currency,
        provider,
      })
      if (!result?.url) throw new Error('no url')
      logEvent(
        'wallet',
        `Opened ${PARTNERS[provider]?.name ?? provider} to buy ${asset.toUpperCase()}`,
        shortAddress(profile.address),
      )
      await Linking.openURL(result.url)
    } catch (error) {
      setNote({
        text: describeError(error, 'The payment page did not open. Try again, or use a site below.').message,
        tone: 'error',
        where: 'buy',
      })
    } finally {
      setOpening(null)
    }
  }

  // Signed checkouts serve the same countries as the partner's public page, so never Indonesia.
  const signed = region === 'other' ? (partners.data ?? []).filter((p) => p in PARTNERS) : []
  const signedNames = new Set(signed.map((p) => PARTNERS[p].name))
  const places = PLACES[region].filter((p) => !signedNames.has(p.name))

  return (
    <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-5 px-4 pt-4 pb-12">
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

      <Card icon="cash-outline" title="Buy with money">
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
            ? 'Pay in rupiah at a licensed exchange, buy SOL or USDC, then send it here. Card checkouts like MoonPay and Ramp do not serve Indonesia.'
            : 'Pay by card on MoonPay, or buy at an exchange and send it here.'}
        </Text>

        {signed.length ? (
          <>
            <Segment
              onChange={setAsset}
              options={[
                { id: 'sol', label: 'Buy SOL' },
                { id: 'usdc', label: 'Buy USDC (dollar)' },
              ]}
              value={asset}
            />
            {signed.map((p) => (
              <PlaceRow
                busy={opening === p}
                disabled={opening !== null}
                hint="Opens the payment page with your address already filled in"
                key={p}
                label={`Continue with ${PARTNERS[p].name}`}
                note={`${PARTNERS[p].note}. Your address is filled in.`}
                onPress={() => void openPartner(p)}
              />
            ))}
          </>
        ) : null}

        {places.map((place) => (
          <PlaceRow
            hint={`Copies your address, then opens ${place.name}`}
            key={place.name}
            label={place.name}
            note={place.note}
            onPress={() => void openPlace(place)}
          />
        ))}
        {note?.where === 'buy' ? <NoteLine text={note.text} tone={note.tone} /> : null}

        <View className="gap-3">
          <Step n={1} text="Tap a name. Mintseer copies your address and opens the site, or its app if you have it." />
          <Step n={2} text="Sign up, pay, and buy SOL or USDC." />
          <Step
            n={3}
            text="Paste your address where it asks where to send, on the Solana network. Any other network loses the money."
          />
        </View>
        <Text className="text-sm leading-5 text-muted">
          These are separate companies. They check your ID the first time and show their fees before you pay. Mintseer
          never sees your card or bank details{signed.length ? '.' : ' and earns nothing from them.'}
        </Text>
      </Card>

      <Card icon="qr-code-outline" title="From another wallet">
        <Text className="text-sm leading-5 text-muted">
          Show your QR code to the other wallet, or copy your address. Only send Solana tokens.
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

      <Text className="text-center text-xs leading-5" style={{ color: mutedColor }}>
        Your address works for every Solana token. Never send coins from another chain to it.
      </Text>
    </ScrollView>
  )
}
