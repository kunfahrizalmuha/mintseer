import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { type Href, useRouter } from 'expo-router'
import { Skeleton } from 'heroui-native/skeleton'
import { type ComponentProps, Fragment, useEffect } from 'react'
import { RefreshControl, ScrollView, View } from 'react-native'

import { apiGet } from '@/features/api/api-client'
import { formatPercent, formatUsd, shortAddress, toNumber } from '@/features/scan/util/format'
import { isSolanaAddress } from '@/features/scan/util/parse-scan-input'
import { openLink, ScanUiAddress, ScanUiDivider, ScanUiSection } from '@/features/scan/ui/scan-ui-section'
import { NUMERIC } from '@/features/scan/ui/scan-ui-tokens'
import { logEvent, upsertProfile, useProfiles } from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ActionButton } from '@/features/shell/ui/action-button'
import { PressableScale } from '@/features/shell/ui/motion'
import { Text } from '@/features/shell/ui/text'

import { fetchWalletActivity, fetchWalletHoldings, type Holding } from '@/features/wallet/data-access/wallet-chain'
import { ActivityRow, HoldingRow } from '@/features/wallet/ui/wallet-rows'
import { followTrader, useTraders } from '@/features/copy/data-access/traders-store'
import { showWatchView } from '@/features/watch/watch-feature-list'

import { openXrayChooser, rememberXray } from './xray-chooser'

type IconName = ComponentProps<typeof Ionicons>['name']

type PnlDoc = {
  data?: { attributes?: { total_realized_pnl_usd?: number | string; total_unrealized_pnl_usd?: number | string } }
}

// A holding is hard to sell when it is worth more than a tenth of all the money in its pools.
function exitRisk(h: Holding): string | null {
  const value = h.valueUsd ?? 0
  if (h.isNative) return null
  if (h.reserveUsd !== null && h.reserveUsd < 10_000 && value > 1) return 'Almost no pool money'
  if (h.reserveUsd !== null && value > h.reserveUsd * 0.1) return 'Hard to sell all at once'
  if (!h.cgId && value > 1) return 'Not on CoinGecko'
  return null
}

// Holdings and transactions come straight from Solana (live); profit and loss from CoinGecko's wallet analysis.
async function fetchXray(address: string) {
  const [wallet, pnl, activity] = await Promise.all([
    fetchWalletHoldings(address),
    apiGet<PnlDoc>(`/v1/cg/onchain/wallets/${address}/pnl`, { networks: 'solana' }).catch(() => null),
    fetchWalletActivity(address).catch(() => []),
  ])
  return { activity, list: wallet.holdings, pnl: pnl?.data?.attributes, total: wallet.total }
}

function Stat({ icon, label, tone, value }: { icon: IconName; label: string; value: string; tone?: 'pass' | 'fail' | 'caution' }) {
  const { mutedColor } = useTheme()
  const color = tone === 'pass' ? 'text-pass' : tone === 'fail' ? 'text-fail' : tone === 'caution' ? 'text-caution' : 'text-foreground'
  return (
    <View className="min-w-[46%] flex-1 gap-1 rounded-2xl bg-background p-3">
      <View className="flex-row items-center gap-1.5">
        <Ionicons color={mutedColor} name={icon} size={14} />
        <Text className="text-xs text-muted">{label}</Text>
      </View>
      <Text className={`text-lg font-semibold ${color}`} numberOfLines={1} style={NUMERIC}>
        {value}
      </Text>
    </View>
  )
}

function Chip({ active, icon, label, onPress }: { icon: IconName; label: string; onPress: () => void; active?: boolean }) {
  const { foregroundColor, tintColor } = useTheme()
  return (
    <PressableScale
      accessibilityRole="button"
      className={`min-h-11 flex-row items-center gap-1.5 rounded-full px-4 ${active ? 'bg-brand/15' : 'bg-surface-secondary'}`}
      onPress={onPress}
    >
      <Ionicons color={active ? tintColor : foregroundColor} name={icon} size={16} />
      <Text className={`text-sm font-semibold ${active ? 'text-brand' : 'text-foreground'}`}>{label}</Text>
    </PressableScale>
  )
}

const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '-' : ''}${formatUsd(Math.abs(value))}`

export function XrayFeature({ address }: { address: string }) {
  const router = useRouter()
  const valid = isSolanaAddress(address)
  const { active, items } = useProfiles()
  const mine = items.find((p) => p.address === address)
  const copying = useTraders().some((t) => t.address === address)
  const query = useQuery({ enabled: valid, queryFn: () => fetchXray(address), queryKey: ['xray', address], staleTime: 60_000 })

  useEffect(() => {
    if (!valid) return
    rememberXray(address)
    logEvent('wallet', 'X-rayed a wallet', shortAddress(address))
  }, [address, valid])

  const data = query.data
  const list = data?.list ?? []
  const flagged = list.map((b) => ({ b, flag: exitRisk(b) })).filter((x) => x.flag)
  const riskyValue = flagged.reduce((sum, x) => sum + (x.b.valueUsd ?? 0), 0)
  const riskShare = data?.total ? (riskyValue / data.total) * 100 : 0
  const realized = toNumber(data?.pnl?.total_realized_pnl_usd ?? null)
  const unrealized = toNumber(data?.pnl?.total_unrealized_pnl_usd ?? null)
  const verdict =
    riskShare >= 40
      ? { text: 'Much of this wallet sits in tokens that are hard to sell or unverified.', tone: 'text-fail' }
      : flagged.length
        ? { text: `${flagged.length} holding${flagged.length === 1 ? '' : 's'} may be hard to sell or unverified.`, tone: 'text-caution' }
        : { text: 'No holding stands out as hard to sell.', tone: 'text-pass' }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-6 px-4 pt-4 pb-10"
      refreshControl={valid ? <RefreshControl onRefresh={() => void query.refetch()} refreshing={query.isRefetching} /> : undefined}
    >
      <View className="gap-3">
        <View className="flex-row items-center gap-3">
          <View className="h-14 w-14 items-center justify-center rounded-full bg-brand/15">
            <Ionicons color="#3D8BFF" name="scan-circle-outline" size={30} />
          </View>
          <View className="flex-1 gap-0.5">
            <Text accessibilityRole="header" className="text-[23px] font-semibold text-foreground" numberOfLines={1}>
              {mine ? mine.label : 'Wallet X-ray'}
            </Text>
            <Text className="text-sm text-muted">
              {mine ? (address === active ? 'Your wallet, in use now' : mine.kind === 'connected' ? 'Your connected wallet' : 'A wallet you follow') : 'Someone else\'s wallet'}
            </Text>
          </View>
        </View>
        {valid ? <ScanUiAddress address={address} label="Copy wallet address" /> : null}
        <View className="flex-row flex-wrap gap-2">
          <Chip icon="swap-horizontal" label="X-ray another wallet" onPress={openXrayChooser} />
          {valid ? (
            <Chip
              active={Boolean(mine)}
              icon={mine ? 'eye' : 'eye-outline'}
              label={mine ? 'In your wallets' : 'Follow this wallet'}
              onPress={() => {
                if (mine) return router.push('/settings/wallets' as Href)
                upsertProfile({ address, kind: 'watch', label: `Wallet ${shortAddress(address)}` }, false)
                logEvent('wallet', 'Following a wallet', shortAddress(address))
              }}
            />
          ) : null}
          {valid && address !== active ? (
            <Chip
              active={copying}
              icon={copying ? 'people' : 'people-outline'}
              label={copying ? 'Copying this trader' : 'Copy this trader'}
              onPress={() => {
                if (!copying) followTrader(address, mine?.label ?? `Trader ${shortAddress(address)}`)
                showWatchView('traders')
                router.navigate('/watch' as Href)
              }}
            />
          ) : null}
          {valid ? <Chip icon="open-outline" label="Solscan" onPress={() => openLink(`https://solscan.io/account/${address}`)} /> : null}
        </View>
      </View>

      {!valid ? (
        <View className="gap-3 rounded-3xl bg-surface p-4">
          <Text className="text-base text-foreground">This is not a Solana wallet address.</Text>
          <ActionButton icon="scan-circle" label="Pick a wallet to X-ray" onPress={openXrayChooser} tone="brand" />
        </View>
      ) : query.isPending ? (
        <View accessibilityLabel="Reading the wallet" accessibilityRole="progressbar" className="gap-3">
          <Skeleton className="h-44 w-full rounded-3xl" />
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton className="h-16 w-full rounded-2xl" key={i} />
          ))}
        </View>
      ) : query.isError || !data ? (
        <View className="gap-3 rounded-3xl bg-surface p-4">
          <Text className="text-base text-foreground">Could not read this wallet right now.</Text>
          <ActionButton icon="refresh" label="Try again" onPress={() => void query.refetch()} />
        </View>
      ) : (
        <>
          <View className="gap-3 rounded-3xl bg-surface p-4">
            <View className="gap-0.5">
              <Text className="text-sm text-muted">Total value on Solana</Text>
              <Text className="font-bold text-foreground" style={[NUMERIC, { fontSize: 36, letterSpacing: -1, lineHeight: 44 }]}>
                {formatUsd(data.total)}
              </Text>
            </View>
            <View className="flex-row flex-wrap gap-2">
              <Stat icon="layers-outline" label="Holdings" value={String(list.length)} />
              <Stat
                icon="warning-outline"
                label="Value at risk"
                tone={riskShare >= 40 ? 'fail' : riskShare > 0 ? 'caution' : 'pass'}
                value={formatPercent(riskShare, 0)}
              />
              <Stat
                icon="cash-outline"
                label="Realized profit"
                tone={realized === null || realized === 0 ? undefined : realized > 0 ? 'pass' : 'fail'}
                value={realized === null ? 'No data' : signed(realized)}
              />
              <Stat
                icon="trending-up-outline"
                label="Unrealized profit"
                tone={unrealized === null || unrealized === 0 ? undefined : unrealized > 0 ? 'pass' : 'fail'}
                value={unrealized === null ? 'No data' : signed(unrealized)}
              />
            </View>
            <View accessibilityLabel={`${formatPercent(riskShare, 0)} of the value is in risky holdings`} className="h-2 flex-row overflow-hidden rounded-full bg-pass/30">
              <View className={riskShare >= 40 ? 'bg-fail' : 'bg-caution'} style={{ width: `${Math.min(100, riskShare)}%` }} />
            </View>
            <Text className={`text-sm font-medium ${verdict.tone}`}>{verdict.text}</Text>
          </View>

          {list.length ? (
            <ScanUiSection collapseKey="xray-holdings" icon="layers-outline" note="Largest first. Tap a token for its full check." title="Holdings">
              {list.map((h, index) => (
                <Fragment key={h.mint}>
                  {index > 0 ? <ScanUiDivider /> : null}
                  <HoldingRow
                    holding={h}
                    note={
                      data.total && h.valueUsd !== null ? `${formatPercent((h.valueUsd / data.total) * 100, 0)} of wallet` : undefined
                    }
                    onPress={() => router.push({ params: { mint: h.mint }, pathname: '/token/[mint]' })}
                    warning={exitRisk(h)}
                  />
                </Fragment>
              ))}
            </ScanUiSection>
          ) : (
            <View className="rounded-3xl bg-surface p-4">
              <Text className="text-base text-muted">This wallet holds no priced tokens on Solana.</Text>
            </View>
          )}

          {data.activity.length ? (
            <ScanUiSection
              collapseKey="xray-trades"
              icon="swap-vertical"
              note="Newest first, read live from Solana. Tap one to see it on Solscan."
              title="Recent activity"
            >
              {data.activity.map((activity, index) => (
                <Fragment key={activity.signature}>
                  {index > 0 ? <ScanUiDivider /> : null}
                  <ActivityRow activity={activity} />
                </Fragment>
              ))}
            </ScanUiSection>
          ) : null}
          <Text className="text-xs text-muted">
            Holdings and activity read live from Solana. Names, logos, prices and profit provided by CoinGecko.
          </Text>
        </>
      )}
    </ScrollView>
  )
}
