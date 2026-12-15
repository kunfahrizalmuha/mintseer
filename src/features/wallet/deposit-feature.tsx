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

// Add money to the wallet on screen. Three ways, in the order most people need them:
// 1. Card or bank, through a licensed partner (MoonPay, Ramp). The partner checks the buyer's ID, takes the
//    payment and sends the coins straight to this address. Shown only when the Mintseer server has a partner key.
// 2. From an exchange app (Indodax, Tokocrypto, Binance): buy there, withdraw on the Solana network.
// 3. From another wallet: the QR code on the Receive screen.

const PARTNERS: Record<string, { name: string; note: string }> = {
  moonpay: { name: 'MoonPay', note: 'Card, Apple Pay, Google Pay or bank transfer' },
  ramp: { name: 'Ramp', note: 'Card, bank transfer or local payment methods' },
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

export function DepositFeature() {
  const router = useRouter()
  const { active, items } = useProfiles()
  const { cluster } = useAppCluster()
  const settings = useSettings()
  const { foregroundColor, mutedColor, tintColor } = useTheme()
  const profile = items.find((p) => p.address === active) ?? items[0]
  const [asset, setAsset] = useState<'sol' | 'usdc'>('sol')
  const [opening, setOpening] = useState<string | null>(null)
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error'; where: 'card' | 'copy' } | null>(null)

  // Which card and bank partners the server has switched on. An older server without the route counts as none.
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
    setNote({ text: 'Address copied. Paste it in your exchange app.', tone: 'ok', where: 'copy' })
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
        text: describeError(error, 'The payment page did not open. Try again, or use an exchange below.').message,
        tone: 'error',
        where: 'card',
      })
    } finally {
      setOpening(null)
    }
  }

  const available = (partners.data ?? []).filter((p) => p in PARTNERS)

  // Card and bank go first once a partner is switched on; until then the ways that work today lead.
  const cardSection = (
    <Card icon="card-outline" title="Pay with card or bank">
      {available.length ? (
        <View accessibilityRole="tablist" className="flex-row rounded-full bg-background p-1">
          {(['sol', 'usdc'] as const).map((a) => (
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: asset === a }}
              className={`min-h-10 flex-1 items-center justify-center rounded-full ${asset === a ? 'bg-accent' : ''}`}
              key={a}
              onPress={() => setAsset(a)}
            >
              <Text className={`text-sm font-medium ${asset === a ? 'text-accent-foreground' : 'text-foreground'}`}>
                {a === 'sol' ? 'Buy SOL' : 'Buy USDC (dollar)'}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {partners.isPending ? (
        <View className="min-h-12 flex-row items-center gap-3">
          <ActivityIndicator color={tintColor} />
          <Text className="text-sm text-muted">Checking which payment partners are open...</Text>
        </View>
      ) : available.length ? (
        <>
          {available.map((p) => (
            <Pressable
              accessibilityHint="Opens the partner's payment page in your browser"
              accessibilityRole="button"
              className="min-h-16 flex-row items-center gap-3 rounded-2xl bg-background px-4 py-3"
              disabled={opening !== null}
              key={p}
              onPress={() => void openPartner(p)}
            >
              <View className="flex-1 gap-0.5">
                <Text className="text-base font-semibold text-foreground">Continue with {PARTNERS[p].name}</Text>
                <Text className="text-sm text-muted">{PARTNERS[p].note}</Text>
              </View>
              {opening === p ? (
                <ActivityIndicator color={tintColor} />
              ) : (
                <Ionicons color={foregroundColor} name="open-outline" size={20} />
              )}
            </Pressable>
          ))}
          <Text className="text-sm leading-5 text-muted">
            The partner checks your ID the first time, takes the payment and sends the coins straight to this wallet,
            usually within minutes. Mintseer never sees your card or bank details. Fees are shown before you pay.
          </Text>
        </>
      ) : (
        <Text className="text-sm leading-5 text-muted">
          {partners.isError
            ? 'Could not check the payment partners right now. Use an exchange app above, or try again later.'
            : 'Paying by card or bank needs a licensed payment partner, and none is switched on in Mintseer yet. Until then, an exchange app (above) takes about 10 minutes.'}
        </Text>
      )}
      {note?.where === 'card' ? <NoteLine text={note.text} tone={note.tone} /> : null}
    </Card>
  )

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

      {available.length ? cardSection : null}

      <Card icon="business-outline" title="From an exchange app">
        <View className="gap-3">
          <Step n={1} text="Buy SOL or USDC in your exchange app: Indodax, Tokocrypto, Binance or another." />
          <Step n={2} text="Tap Withdraw and pick the Solana network (SOL). Any other network loses the money." />
          <Step n={3} text="Paste your Mintseer address and send. It arrives in about a minute." />
        </View>
        <IconButton icon="copy-outline" label="Copy my address" onPress={() => void copyAddress()} />
        {note?.where === 'copy' ? <NoteLine text={note.text} tone={note.tone} /> : null}
      </Card>

      <Card icon="qr-code-outline" title="From another wallet">
        <Text className="text-sm leading-5 text-muted">
          Show your QR code to the other wallet, or share your address. Only send Solana tokens.
        </Text>
        <IconButton
          icon="qr-code-outline"
          label="Show my QR code"
          onPress={() => router.push('/wallet/receive' as Href)}
          variant="secondary"
        />
      </Card>

      {available.length ? null : cardSection}

      <Text className="text-center text-xs leading-5" style={{ color: mutedColor }}>
        Your address works for every Solana token. Never send coins from another chain to it.
      </Text>
    </ScrollView>
  )
}
