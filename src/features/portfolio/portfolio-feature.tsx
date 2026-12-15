import Ionicons from '@expo/vector-icons/Ionicons'
import { type Address } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { describeError } from '@/features/shell/data-access/friendly-error'
import { fetchWalletActivity, fetchWalletHoldings } from '@/features/wallet/data-access/wallet-chain'
import { ActivityLoading, HoldingsLoading } from '@/features/wallet/ui/wallet-loading'
import { ActivityRow, HOLDINGS_PAGE, HoldingRow, ShowMoreRow } from '@/features/wallet/ui/wallet-rows'
import { connectOnce } from '@/features/wallet/data-access/wallet-session'
import { openXrayChooser } from '@/features/xray/xray-chooser'
import { type Href, useRouter } from 'expo-router'
import { Skeleton } from 'heroui-native/skeleton'
import { Fragment, useEffect, useState } from 'react'
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native'
import { requestPinWidget } from 'react-native-android-widget'
import { formatUsd } from '@/features/scan/util/format'
import { ScanUiAddress, ScanUiDivider } from '@/features/scan/ui/scan-ui-section'
import { NUMERIC } from '@/features/scan/ui/scan-ui-tokens'
import { updateSettings, upsertProfile, useProfiles, useSettings } from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { FadeInItem, PressableScale } from '@/features/shell/ui/motion'

import { WalletHealth } from './wallet-health'
import { rememberPortfolio } from './data-access/portfolio-snapshot'
import { PORTFOLIO_WIDGET, updatePortfolioWidget } from '@/features/watch/widget/widget-task-handler'
import { useGetPrimarySkrDomain } from '@/features/wallet/data-access/use-get-primary-skr-domain'
import { useHasSeekerGenesisToken } from '@/features/wallet/data-access/use-has-seeker-genesis-token'
import { setSeekerVerified } from '@/features/watch/data-access/watchlist-store'
import { ActionButton as PillButton } from '@/features/shell/ui/action-button'
import { IconButton } from '@/features/shell/ui/icon-button'
import { Text } from '@/features/shell/ui/text'

// Seeker identity for the shown wallet: its .skr name and whether it holds a Seeker Genesis Token. Only a wallet the
// person controls (approved in their wallet app) counts as "Seeker verified" and gets the larger watchlist; a
// watch-only address anyone can paste just shows that it holds the token.
function SeekerBadges({ address, owned }: { address: string; owned: boolean }) {
  const domain = useGetPrimarySkrDomain(address as Address)
  const genesis = useHasSeekerGenesisToken(address as Address)
  useEffect(() => {
    if (owned && genesis.data !== undefined) setSeekerVerified(Boolean(genesis.data))
  }, [genesis.data, owned])
  const name =
    typeof domain.data === 'string' ? domain.data : (domain.data as { domain?: string } | null | undefined)?.domain
  if (!name && !genesis.data) return null
  return (
    <View className="flex-row flex-wrap items-center justify-center gap-2">
      {name ? <Text className="text-sm font-semibold text-brand">{name}</Text> : null}
      {genesis.data && owned ? (
        <View className="flex-row items-center gap-1 rounded-full bg-emerald-500/15 px-3 py-1">
          <Ionicons color="#059669" name="shield-checkmark" size={14} />
          <Text className="text-xs font-semibold text-pass">Seeker verified</Text>
        </View>
      ) : genesis.data ? (
        <View className="rounded-full bg-surface px-3 py-1">
          <Text className="text-xs font-medium text-muted">Holds a Seeker Genesis Token</Text>
        </View>
      ) : null}
    </View>
  )
}

function ActionButton({
  href,
  icon,
  label,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name']
  label: string
  href?: Href
  onPress?: () => void
}) {
  const router = useRouter()
  const { foregroundColor } = useTheme()
  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityRole="button"
      className="flex-1 items-center gap-2"
      onPress={onPress ?? (() => href && router.push(href))}
    >
      <View className="h-14 w-14 items-center justify-center rounded-full bg-surface">
        <Ionicons color={foregroundColor} name={icon} size={24} />
      </View>
      <Text className="text-xs font-medium text-foreground">{label}</Text>
    </PressableScale>
  )
}

const WALLET_PERKS: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; note: string }[] = [
  { icon: 'pie-chart-outline', note: 'Every token you hold, valued in your currency.', title: 'Your full balance' },
  { icon: 'medkit-outline', note: 'The 19-check report on your largest tokens at once.', title: 'Wallet health' },
  {
    icon: 'swap-horizontal-outline',
    note: 'Buy, sell and send. You approve each one in your wallet.',
    title: 'Trade safely',
  },
  { icon: 'phone-portrait-outline', note: 'Shows your .skr name and the Seeker badge.', title: 'Made for Seeker' },
]

export function PortfolioFeature() {
  const router = useRouter()
  const wallet = useMobileWallet()
  const { mutedColor, tintColor } = useTheme()
  const settings = useSettings()
  const { active, items } = useProfiles()
  const [tab, setTab] = useState<'holdings' | 'history'>('holdings')
  const [pulling, setPulling] = useState(false)
  const [shown, setShown] = useState(HOLDINGS_PAGE)

  // A wallet connected through Mobile Wallet Adapter becomes a profile automatically.
  useEffect(() => {
    if (wallet.account) {
      upsertProfile(
        { address: wallet.account.address, kind: 'connected', label: wallet.account.label ?? 'Mobile wallet' },
        !active,
      )
    }
  }, [wallet.account, active])

  const profile = items.find((p) => p.address === active) ?? items[0]
  const address = profile?.address
  // Read from Solana itself, so a swap shows up the moment it confirms; refreshed every 20 seconds while on screen.
  const portfolio = useQuery({
    enabled: Boolean(address),
    queryFn: () => fetchWalletHoldings(address!),
    queryKey: ['wallet-holdings', address],
    refetchInterval: 20_000,
    staleTime: 10_000,
  })
  // Read in the background once the balances are in, so opening History is instant.
  // Every fresh read is kept for the Portfolio home-screen widget, and a placed widget is redrawn with it.
  const label = profile?.label
  useEffect(() => {
    if (!portfolio.data || !address || !label) return
    rememberPortfolio({ address, label }, portfolio.data)
    void updatePortfolioWidget()
  }, [portfolio.data, address, label])
  const history = useQuery({
    enabled: Boolean(address) && (tab === 'history' || portfolio.isSuccess),
    queryFn: () => fetchWalletActivity(address!),
    queryKey: ['wallet-activity', address],
    staleTime: 10_000,
  })

  if (!profile) {
    return (
      <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-6 px-4 pt-6 pb-10">
        <View className="gap-2">
          <Text accessibilityRole="header" className="text-[23px] font-semibold text-foreground">
            Your wallets
          </Text>
          <Text className="text-base leading-6 text-muted">
            Make a new wallet right here, connect the one you use (Seeker Seed Vault, Phantom, Solflare), or add any
            address to follow it.
          </Text>
        </View>
        <PillButton
          icon="add-circle"
          label="Create a new wallet"
          onPress={() => router.push('/wallet/create' as Href)}
          tone="brand"
        />
        <PillButton
          onPress={async () => {
            try {
              await connectOnce(wallet)
            } catch (error) {
              const { kind, message } = describeError(
                error,
                'The wallet did not connect. Open your wallet app and try again.',
              )
              // Closing the wallet is a choice, and a missing wallet app already opened the install guide.
              if (kind !== 'cancelled' && kind !== 'declined' && kind !== 'no-wallet') {
                Alert.alert('Could not connect', message)
              }
            }
          }}
          icon="wallet"
          label="Connect a wallet app"
          tone="soft"
        />
        <PillButton
          iconRight="arrow-forward"
          label="Add a watch-only address"
          onPress={() => router.push('/wallet/profiles' as Href)}
          tone="outline"
        />
        <View className="gap-3">
          <Text className="text-sm font-semibold text-muted">What you get</Text>
          <View className="overflow-hidden rounded-3xl bg-surface">
            {WALLET_PERKS.map((perk, index) => (
              <FadeInItem index={index} key={perk.title}>
                {index > 0 ? <ScanUiDivider /> : null}
                <View className="min-h-16 flex-row items-center gap-4 px-4 py-3">
                  <View className="h-10 w-10 items-center justify-center rounded-full bg-brand/10">
                    <Ionicons color={tintColor} name={perk.icon} size={20} />
                  </View>
                  <View className="flex-1 gap-0.5">
                    <Text className="text-base font-medium text-foreground">{perk.title}</Text>
                    <Text className="text-sm leading-5 text-muted">{perk.note}</Text>
                  </View>
                </View>
              </FadeInItem>
            ))}
          </View>
        </View>
      </ScrollView>
    )
  }

  const hidden = settings.hideBalances
  const mask = (text: string) => (hidden ? '****' : text)

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-6 px-4 pt-3 pb-10"
      refreshControl={
        // The spinner shows only for a pull; the quiet refresh every 20 seconds does not flash it.
        <RefreshControl
          onRefresh={() => {
            setPulling(true)
            void Promise.all([portfolio.refetch(), tab === 'history' ? history.refetch() : null]).finally(() =>
              setPulling(false),
            )
          }}
          refreshing={pulling}
        />
      }
    >
      <View className="flex-row items-center gap-3">
        <Pressable
          accessibilityHint="Switch or add wallets"
          accessibilityRole="button"
          className="min-h-12 flex-1 flex-row items-center gap-3"
          onPress={() => router.push('/wallet/profiles' as Href)}
        >
          <View className="h-11 w-11 items-center justify-center rounded-full bg-brand">
            <Text className="text-base font-bold text-brand-foreground">{profile.label.slice(0, 1).toUpperCase()}</Text>
          </View>
          <View className="flex-1">
            <View className="flex-row items-center gap-1">
              <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
                {profile.label}
              </Text>
              <Ionicons color={mutedColor} name="chevron-down" size={16} />
            </View>
            <Text className="text-xs text-muted">
              {profile.kind === 'connected'
                ? wallet.account?.address === profile.address
                  ? 'Connected'
                  : 'Reconnect to sign'
                : profile.kind === 'local'
                  ? 'On this phone'
                  : 'Watch only'}
              {items.length > 1 ? `, ${items.length} wallets` : ''}
            </Text>
          </View>
        </Pressable>
        <Pressable
          accessibilityLabel={hidden ? 'Show balances' : 'Hide balances'}
          accessibilityRole="button"
          className="h-11 w-11 items-center justify-center rounded-full bg-surface"
          onPress={() => {
            updateSettings({ hideBalances: !hidden })
            void updatePortfolioWidget()
          }}
        >
          <Ionicons color={mutedColor} name={hidden ? 'eye-off-outline' : 'eye-outline'} size={20} />
        </Pressable>
      </View>

      <View className="items-center gap-2 py-2">
        <Text className="text-sm text-muted">Total value</Text>
        {portfolio.isPending ? (
          <Skeleton className="h-12 w-52 rounded-2xl" />
        ) : (
          <Text
            accessibilityLabel={hidden ? 'Balance hidden' : undefined}
            className="font-bold text-foreground"
            style={[NUMERIC, { fontSize: 44, letterSpacing: -1, lineHeight: 52 }]}
          >
            {mask(formatUsd(portfolio.data?.total ?? 0))}
          </Text>
        )}
        <ScanUiAddress address={profile.address} align="center" label="Copy wallet address" />
        <SeekerBadges
          address={profile.address}
          owned={
            profile.kind === 'local' ||
            (profile.kind === 'connected' && (wallet.accounts ?? []).some((a) => a.address === profile.address))
          }
        />
      </View>

      <View className="flex-row">
        <ActionButton href={'/wallet/deposit' as Href} icon="add" label="Add money" />
        <ActionButton href={'/wallet/receive' as Href} icon="qr-code-outline" label="Receive" />
        <ActionButton href={'/wallet/send' as Href} icon="paper-plane-outline" label="Send" />
        <ActionButton href={'/trade/select' as Href} icon="swap-horizontal-outline" label="Swap" />
        <ActionButton icon="scan-circle-outline" label="X-ray" onPress={openXrayChooser} />
      </View>

      <View className="gap-3 rounded-3xl bg-surface p-4">
        <View className="gap-0.5">
          <Text className="text-base font-semibold text-foreground">Tap to pay</Text>
          <Text className="text-sm leading-5 text-muted">
            Pay a shop with any token, or take a payment in your currency. It settles in USDC.
          </Text>
        </View>
        <View className="flex-row gap-3">
          <IconButton
            className="flex-1"
            icon="card-outline"
            label="Pay"
            onPress={() => router.push('/wallet/pay' as Href)}
            size="md"
            variant="secondary"
          />
          <IconButton
            className="flex-1"
            icon="storefront-outline"
            label="Get paid"
            onPress={() => router.push('/wallet/get-paid' as Href)}
            size="md"
            variant="secondary"
          />
        </View>
      </View>

      <Pressable
        accessibilityHint="Asks Android to place the Portfolio widget on your home screen"
        accessibilityLabel="Add a home screen widget"
        accessibilityRole="button"
        android_ripple={{ color: '#80808026' }}
        className="min-h-14 flex-row items-center gap-3 rounded-3xl bg-surface px-4 py-3"
        onPress={async () => {
          const pinned = await requestPinWidget({ widgetName: PORTFOLIO_WIDGET }).catch(() => false)
          if (!pinned) {
            Alert.alert('Add the widget yourself', 'Long-press your home screen, tap Widgets, then find Mintseer portfolio.')
          }
        }}
      >
        <View className="h-10 w-10 items-center justify-center rounded-full bg-brand/10">
          <Ionicons color={tintColor} name="apps-outline" size={20} />
        </View>
        <View className="flex-1 gap-0.5">
          <Text className="text-base font-medium text-foreground">Add a home screen widget</Text>
          <Text className="text-sm leading-5 text-muted">
            {"This wallet's value, today's move and profit, without opening the app."}
          </Text>
        </View>
        <Ionicons color={mutedColor} name="add-circle-outline" size={22} />
      </Pressable>

      <View accessibilityRole="tablist" className="flex-row rounded-full bg-surface p-1">
        {(['holdings', 'history'] as const).map((t) => (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
            className={`min-h-10 flex-1 items-center justify-center rounded-full ${tab === t ? 'bg-accent' : ''}`}
            key={t}
            onPress={() => setTab(t)}
          >
            <Text className={`text-sm font-medium ${tab === t ? 'text-accent-foreground' : 'text-foreground'}`}>
              {t === 'holdings' ? 'Holdings' : 'History'}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'holdings' ? (
        portfolio.isPending ? (
          <View className="gap-4">
            <HoldingsLoading address={profile.address} />
            {Array.from({ length: 3 }, (_, i) => (
              <View className="flex-row items-center gap-3" key={i}>
                <Skeleton className="h-11 w-11 rounded-full" />
                <Skeleton className="h-4 flex-1 rounded-md" />
                <Skeleton className="h-4 w-20 rounded-md" />
              </View>
            ))}
          </View>
        ) : portfolio.isError && !portfolio.data ? (
          <View className="gap-3 rounded-3xl bg-surface p-4">
            <Text className="text-base font-semibold text-foreground">Could not read this wallet</Text>
            <Text className="text-sm leading-5 text-muted">
              The Solana network did not answer in time. Check your connection, then try again.
            </Text>
            <PillButton icon="refresh" label="Try again" onPress={() => void portfolio.refetch()} tone="soft" />
          </View>
        ) : portfolio.data?.holdings.length ? (
          <View className="gap-4">
            <WalletHealth
              holdings={portfolio.data.holdings.map((h) => ({
                address: h.mint,
                image: h.image,
                name: h.name,
                symbol: h.symbol,
                token_type: h.isNative ? 'native' : 'token',
              }))}
            />
            <View className="rounded-3xl bg-surface">
              {portfolio.data.holdings.slice(0, shown).map((h, index) => (
                <Fragment key={h.mint}>
                  {index > 0 ? <ScanUiDivider /> : null}
                  <HoldingRow
                    holding={h}
                    mask={mask}
                    onPress={() => router.push({ params: { mint: h.mint }, pathname: '/token/[mint]' })}
                  />
                </Fragment>
              ))}
              {portfolio.data.holdings.length > shown ? (
                <>
                  <ScanUiDivider />
                  <ShowMoreRow
                    onPress={() => setShown((n) => n + HOLDINGS_PAGE * 2)}
                    remaining={portfolio.data.holdings.length - shown}
                  />
                </>
              ) : null}
            </View>
          </View>
        ) : (
          <View className="gap-3 rounded-3xl bg-surface p-4">
            <Text className="text-base font-semibold text-foreground">No tokens in this wallet yet</Text>
            <Text className="text-sm leading-5 text-muted">
              Move money in from an exchange app or another wallet. It takes a few minutes.
            </Text>
            <PillButton icon="add" label="Add money" onPress={() => router.push('/wallet/deposit' as Href)} tone="soft" />
          </View>
        )
      ) : history.isPending ? (
        <View className="gap-3">
          <ActivityLoading address={profile.address} />
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton className="h-16 w-full rounded-2xl" key={i} />
          ))}
        </View>
      ) : history.data?.length ? (
        <View className="rounded-3xl bg-surface">
          {history.data.map((activity, index) => (
            <Fragment key={activity.signature}>
              {index > 0 ? <ScanUiDivider /> : null}
              <ActivityRow activity={activity} mask={mask} />
            </Fragment>
          ))}
        </View>
      ) : history.isError ? (
        <View className="gap-3 rounded-3xl bg-surface p-4">
          <Text className="text-sm text-muted">Could not read this wallet&apos;s history right now.</Text>
          <PillButton icon="refresh" label="Try again" onPress={() => void history.refetch()} tone="soft" />
        </View>
      ) : (
        <Text className="text-sm text-muted">No transactions for this wallet on Solana yet.</Text>
      )}
      <Text className="text-xs text-muted">
        Balances and history read live from Solana. Names, logos and prices provided by CoinGecko.
      </Text>
    </ScrollView>
  )
}
