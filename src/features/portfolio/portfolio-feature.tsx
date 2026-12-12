import Ionicons from '@expo/vector-icons/Ionicons'
import { type Address } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { describeError } from '@/features/shell/data-access/friendly-error'
import { connectOnce } from '@/features/wallet/data-access/wallet-session'
import { openXrayChooser } from '@/features/xray/xray-chooser'
import { type Href, useRouter } from 'expo-router'
import { Skeleton } from 'heroui-native/skeleton'
import { Fragment, useEffect, useState } from 'react'
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native'
import { apiGet } from '@/features/api/api-client'
import type { CgList, CgTokenAttributes } from '@/features/scan/data-access/coingecko-types'
import { WSOL_MINT } from '@/features/scan/data-access/fetch-token-facts'
import {
  formatAge,
  formatPrice,
  formatSignedPercent,
  formatUsd,
  toNumber,
} from '@/features/scan/util/format'
import { openLink, ScanUiAddress, ScanUiDivider } from '@/features/scan/ui/scan-ui-section'
import { NUMERIC } from '@/features/scan/ui/scan-ui-tokens'
import {
  updateSettings,
  upsertProfile,
  useProfiles,
  useSettings,
} from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { FadeInItem, PressableScale } from '@/features/shell/ui/motion'
import { TokenLogo } from '@/features/shell/ui/token-logo'

import { WalletHealth } from './wallet-health'
import { useGetPrimarySkrDomain } from '@/features/wallet/data-access/use-get-primary-skr-domain'
import { useHasSeekerGenesisToken } from '@/features/wallet/data-access/use-has-seeker-genesis-token'
import { setSeekerVerified } from '@/features/watch/data-access/watchlist-store'
import { ActionButton as PillButton } from '@/features/shell/ui/action-button'
import { Text } from '@/features/shell/ui/text'

// Seeker identity for the shown wallet: its .skr name and whether it holds a Seeker Genesis Token. Only a wallet the
// person controls (approved in their wallet app) counts as "Seeker verified" and unlocks the larger watchlist; a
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

type Balance = {
  address: string
  name: string
  symbol: string
  token_type: string
  balance: string
  price_usd: string | null
  value_usd: string | null
  h24_price_change_percentage: string | null
}
type BalancesDoc = { data?: { attributes?: { total_value_usd?: string; balances?: Balance[] } } }
type WalletTrade = { attributes: Record<string, string | number | boolean | null> }

const NATIVE_SOL = '11111111111111111111111111111111'

async function fetchPortfolio(address: string) {
  const doc = await apiGet<BalancesDoc>(`/v1/cg/onchain/wallets/${address}/balances`, {
    networks: 'solana',
    per_page: 50,
    sort: 'value_usd_desc',
  })
  const balances = (doc?.data?.attributes?.balances ?? []).filter((b) => (toNumber(b.value_usd) ?? 0) >= 0.01)
  // Wallet balances carry no logos, so one batch token lookup fills them in.
  const mints = balances.slice(0, 29).map((b) => (b.address === NATIVE_SOL ? WSOL_MINT : b.address))
  const logos = new Map<string, string | null>()
  if (mints.length) {
    const multi = await apiGet<CgList<CgTokenAttributes>>(
      `/v1/cg/onchain/networks/solana/tokens/multi/${mints.join(',')}`,
    ).catch(() => null)
    for (const t of multi?.data ?? []) logos.set(t.attributes.address, t.attributes.image_url)
  }
  return {
    holdings: balances.map((b) => ({
      ...b,
      image: logos.get(b.address === NATIVE_SOL ? WSOL_MINT : b.address) ?? null,
    })),
    total: toNumber(doc?.data?.attributes?.total_value_usd ?? null) ?? 0,
  }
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
  { icon: 'swap-horizontal-outline', note: 'Buy, sell and send. You approve each one in your wallet.', title: 'Trade safely' },
  { icon: 'phone-portrait-outline', note: 'Shows your .skr name and the Seeker badge.', title: 'Made for Seeker' },
]

export function PortfolioFeature() {
  const router = useRouter()
  const wallet = useMobileWallet()
  const { mutedColor, tintColor } = useTheme()
  const settings = useSettings()
  const { active, items } = useProfiles()
  const [tab, setTab] = useState<'holdings' | 'history'>('holdings')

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
  const portfolio = useQuery({
    enabled: Boolean(address),
    queryFn: () => fetchPortfolio(address!),
    queryKey: ['portfolio', address],
    staleTime: 60_000,
  })
  const history = useQuery({
    enabled: Boolean(address) && tab === 'history',
    queryFn: async () =>
      (
        await apiGet<{ data?: WalletTrade[] }>(`/v1/cg/onchain/networks/solana/wallets/${address}/trades`, {
          per_page: 30,
        })
      )?.data ?? [],
    queryKey: ['wallet-trades', address],
    staleTime: 60_000,
  })

  if (!profile) {
    return (
      <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-6 px-4 pt-6 pb-10">
        <View className="gap-2">
          <Text accessibilityRole="header" className="text-[23px] font-semibold text-foreground">
            Your wallets
          </Text>
          <Text className="text-base leading-6 text-muted">
            Connect a wallet to trade and send, or add any address to follow it. Your keys stay in your wallet app or
            the Seeker Seed Vault; Mintseer never stores them.
          </Text>
        </View>
        <PillButton
          onPress={async () => {
            try {
              await connectOnce(wallet)
            } catch (error) {
              const { kind, message } = describeError(error, 'The wallet did not connect. Open your wallet app and try again.')
              // Closing the wallet is a choice, and a missing wallet app already opened the install guide.
              if (kind !== 'cancelled' && kind !== 'declined' && kind !== 'no-wallet') {
                Alert.alert('Could not connect', message)
              }
            }
          }}
          icon="wallet"
          label="Connect wallet"
          tone="brand"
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
  const mask = (text: string) => (hidden ? '••••' : text)

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-6 px-4 pt-3 pb-10"
      refreshControl={<RefreshControl onRefresh={() => void portfolio.refetch()} refreshing={portfolio.isRefetching} />}
    >
      <View className="flex-row items-center gap-3">
        <Pressable
          accessibilityHint="Switch or add wallets"
          accessibilityRole="button"
          className="min-h-12 flex-1 flex-row items-center gap-3"
          onPress={() => router.push('/wallet/profiles' as Href)}
        >
          <View className="h-11 w-11 items-center justify-center rounded-full bg-brand">
            <Text className="text-base font-bold text-brand-foreground">
              {profile.label.slice(0, 1).toUpperCase()}
            </Text>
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
                : 'Watch only'}
              {items.length > 1 ? ` · ${items.length} wallets` : ''}
            </Text>
          </View>
        </Pressable>
        <Pressable
          accessibilityLabel={hidden ? 'Show balances' : 'Hide balances'}
          accessibilityRole="button"
          className="h-11 w-11 items-center justify-center rounded-full bg-surface"
          onPress={() => updateSettings({ hideBalances: !hidden })}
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
          owned={profile.kind === 'connected' && (wallet.accounts ?? []).some((a) => a.address === profile.address)}
        />
      </View>

      <View className="flex-row">
        <ActionButton href={'/wallet/receive' as Href} icon="qr-code-outline" label="Receive" />
        <ActionButton href={'/wallet/send' as Href} icon="paper-plane-outline" label="Send" />
        <ActionButton href={'/trade/select' as Href} icon="swap-horizontal-outline" label="Swap" />
        <ActionButton icon="scan-circle-outline" label="X-ray" onPress={openXrayChooser} />
      </View>

      <View accessibilityRole="tablist" className="flex-row rounded-full bg-surface p-1">
        {(['holdings', 'history'] as const).map((t) => (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
            className={`min-h-10 flex-1 items-center justify-center rounded-full ${tab === t ? 'bg-accent' : ''}`}
            key={t}
            onPress={() => setTab(t)}
          >
            <Text
              className={`text-sm font-medium ${tab === t ? 'text-accent-foreground' : 'text-foreground'}`}
            >
              {t === 'holdings' ? 'Holdings' : 'History'}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'holdings' ? (
        portfolio.isPending ? (
          <View className="gap-4">
            {Array.from({ length: 5 }, (_, i) => (
              <View className="flex-row items-center gap-3" key={i}>
                <Skeleton className="h-11 w-11 rounded-full" />
                <Skeleton className="h-4 flex-1 rounded-md" />
                <Skeleton className="h-4 w-20 rounded-md" />
              </View>
            ))}
          </View>
        ) : portfolio.data?.holdings.length ? (
          <View className="gap-4">
            <WalletHealth holdings={portfolio.data.holdings} />
            <View className="rounded-3xl bg-surface">
              {portfolio.data.holdings.map((h, index) => {
                const change = toNumber(h.h24_price_change_percentage)
                const mint = h.address === NATIVE_SOL ? WSOL_MINT : h.address
                return (
                  <Fragment key={h.address}>
                    {index > 0 ? <ScanUiDivider /> : null}
                    <Pressable
                      accessibilityRole="button"
                      android_ripple={{ color: '#80808033' }}
                      className="min-h-16 flex-row items-center gap-3 px-4 py-3"
                      onPress={() => router.push({ params: { mint }, pathname: '/token/[mint]' })}
                    >
                      <TokenLogo mint={mint} size={42} symbol={h.symbol} uri={h.image} />
                      <View className="flex-1">
                        <Text
                          className="text-base font-semibold text-foreground"
                          numberOfLines={1}
                        >
                          {h.name}
                        </Text>
                        <Text className="text-xs text-muted" style={NUMERIC}>
                          {mask(
                            `${Number(h.balance).toLocaleString('en-US', { maximumFractionDigits: 4 })} ${h.symbol}`,
                          )}
                        </Text>
                      </View>
                      <View className="items-end">
                        <Text className="text-base font-semibold text-foreground" style={NUMERIC}>
                          {mask(formatUsd(toNumber(h.value_usd)))}
                        </Text>
                        <Text
                          className={`text-xs ${change === null ? 'text-muted' : change >= 0 ? 'text-pass' : 'text-fail'}`}
                          style={NUMERIC}
                        >
                          {formatPrice(toNumber(h.price_usd))} {formatSignedPercent(change)}
                        </Text>
                      </View>
                    </Pressable>
                  </Fragment>
                )
              })}
            </View>
          </View>
        ) : (
          <View className="gap-2 rounded-3xl bg-surface p-4">
            <Text className="text-base font-semibold text-foreground">
              No tokens on Solana mainnet yet
            </Text>
            <Text className="text-sm leading-5 text-muted">
              Tap Receive to see your address and QR code.
            </Text>
          </View>
        )
      ) : history.isPending ? (
        <Skeleton className="h-40 w-full rounded-xl" />
      ) : history.data?.length ? (
        <View className="rounded-3xl bg-surface">
          {history.data.map((trade, index) => {
            const a = trade.attributes
            const buy = a.kind === 'buy'
            return (
              <Fragment key={`${a.tx_hash}-${index}`}>
                {index > 0 ? <ScanUiDivider /> : null}
                <Pressable
                  accessibilityRole="link"
                  className="min-h-14 flex-row items-center gap-3 px-4 py-3"
                  onPress={() => typeof a.tx_hash === 'string' && openLink(`https://solscan.io/tx/${a.tx_hash}`)}
                >
                  <Ionicons
                    color={buy ? '#047857' : '#B91C1C'}
                    name={buy ? 'arrow-down-circle' : 'arrow-up-circle'}
                    size={28}
                  />
                  <View className="flex-1">
                    <Text className="text-base font-medium text-foreground">
                      {buy ? 'Bought' : 'Sold'}
                    </Text>
                    <Text className="text-xs text-muted">
                      {typeof a.block_timestamp === 'string' ? `${formatAge(a.block_timestamp)} ago` : ''}
                    </Text>
                  </View>
                  <Text className="text-base font-medium text-foreground" style={NUMERIC}>
                    {mask(formatUsd(toNumber(a.volume_in_usd as string | null)))}
                  </Text>
                </Pressable>
              </Fragment>
            )
          })}
        </View>
      ) : (
        <Text className="text-sm text-muted">
          No DEX trades on Solana mainnet for this wallet yet.
        </Text>
      )}
      <Text className="text-xs text-muted">Balances, prices and trades provided by CoinGecko.</Text>
    </ScrollView>
  )
}
