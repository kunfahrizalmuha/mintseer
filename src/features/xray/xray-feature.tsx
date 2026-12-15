import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { type Href, useRouter } from 'expo-router'
import { Skeleton } from 'heroui-native/skeleton'
import { type ComponentProps, Fragment, useEffect, useState } from 'react'
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native'

import { apiGet } from '@/features/api/api-client'
import { formatPercent, formatUsd, shortAddress, toNumber } from '@/features/scan/util/format'
import { isSolanaAddress } from '@/features/scan/util/parse-scan-input'
import { openLink, ScanUiAddress, ScanUiDivider, ScanUiSection } from '@/features/scan/ui/scan-ui-section'
import { NUMERIC } from '@/features/scan/ui/scan-ui-tokens'
import { logEvent, upsertProfile, useProfiles } from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ActionButton } from '@/features/shell/ui/action-button'
import { LoadingSteps } from '@/features/shell/ui/loading-steps'
import { PressableScale } from '@/features/shell/ui/motion'
import { Text } from '@/features/shell/ui/text'

import { fetchWalletActivity, fetchWalletHoldings, type Holding } from '@/features/wallet/data-access/wallet-chain'
import { ActivityLoading, useActivitySteps, useHoldingsSteps } from '@/features/wallet/ui/wallet-loading'
import { ActivityRow, HOLDINGS_PAGE, HoldingRow, ShowMoreRow } from '@/features/wallet/ui/wallet-rows'
import { followTrader, useTraders } from '@/features/copy/data-access/traders-store'
import { showWatchView } from '@/features/watch/watch-feature-list'

import { openXrayChooser, rememberXray } from './xray-chooser'

type IconName = ComponentProps<typeof Ionicons>['name']

type Pnl = { total_realized_pnl_usd?: number | string; total_unrealized_pnl_usd?: number | string }
type PnlDoc = { data?: { attributes?: Pnl } }

// A holding is hard to sell when it is worth more than a tenth of all the money in its pools.
function exitRisk(h: Holding): string | null {
  const value = h.valueUsd ?? 0
  if (h.isNative) return null
  if (h.reserveUsd !== null && h.reserveUsd < 10_000 && value > 1) return 'Almost no pool money'
  if (h.reserveUsd !== null && value > h.reserveUsd * 0.1) return 'Hard to sell all at once'
  if (!h.cgId && value > 1) return 'Not on CoinGecko'
  return null
}

// Profit and loss come from CoinGecko's wallet analysis; a wallet it has not analysed simply has none.
async function fetchPnl(address: string): Promise<Pnl | null> {
  const doc = await apiGet<PnlDoc>(`/v1/cg/onchain/wallets/${address}/pnl`, { networks: 'solana' })
  return doc?.data?.attributes ?? null
}

function Stat({
  icon,
  label,
  loading,
  tone,
  value,
}: {
  icon: IconName
  label: string
  value: string
  tone?: 'pass' | 'fail' | 'caution'
  loading?: boolean
}) {
  const { mutedColor, tintColor } = useTheme()
  const color = tone === 'pass' ? 'text-pass' : tone === 'fail' ? 'text-fail' : tone === 'caution' ? 'text-caution' : 'text-foreground'
  return (
    <View className="min-w-[46%] flex-1 gap-1 rounded-2xl bg-background p-3">
      <View className="flex-row items-center gap-1.5">
        <Ionicons color={mutedColor} name={icon} size={14} />
        <Text className="text-xs text-muted">{label}</Text>
      </View>
      {loading ? (
        <View accessibilityLabel={`${label} is loading`} className="h-7 flex-row items-center gap-2">
          <ActivityIndicator color={tintColor} size="small" />
          <Text className="text-sm text-muted">Loading</Text>
        </View>
      ) : (
        <Text className={`text-lg font-semibold ${color}`} numberOfLines={1} style={NUMERIC}>
          {value}
        </Text>
      )}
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
  // Three reads that show up as each one lands, instead of one wait for all of them. The keys are the ones the
  // Wallet screen uses, so a wallet already open there shows here at once.
  const holdings = useQuery({
    enabled: valid,
    queryFn: () => fetchWalletHoldings(address),
    queryKey: ['wallet-holdings', address],
    staleTime: 30_000,
  })
  const activity = useQuery({
    enabled: valid,
    queryFn: () => fetchWalletActivity(address),
    queryKey: ['wallet-activity', address],
    staleTime: 30_000,
  })
  const pnl = useQuery({ enabled: valid, queryFn: () => fetchPnl(address), queryKey: ['wallet-pnl', address], staleTime: 60_000 })
  const [pulling, setPulling] = useState(false)
  const [shown, setShown] = useState(HOLDINGS_PAGE)
  const holdingSteps = useHoldingsSteps(valid ? address : '')
  const activitySteps = useActivitySteps(valid ? address : '')

  useEffect(() => {
    if (!valid) return
    rememberXray(address)
    logEvent('wallet', 'X-rayed a wallet', shortAddress(address))
  }, [address, valid])

  const data = holdings.data
  const list = data?.holdings ?? []
  const flagged = list.map((b) => ({ b, flag: exitRisk(b) })).filter((x) => x.flag)
  const riskyValue = flagged.reduce((sum, x) => sum + (x.b.valueUsd ?? 0), 0)
  const riskShare = data?.total ? (riskyValue / data.total) * 100 : 0
  const realized = toNumber(pnl.data?.total_realized_pnl_usd ?? null)
  const unrealized = toNumber(pnl.data?.total_unrealized_pnl_usd ?? null)
  const history = activity.data ?? []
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
      refreshControl={
        valid ? (
          <RefreshControl
            onRefresh={() => {
              setPulling(true)
              void Promise.all([holdings.refetch(), activity.refetch(), pnl.refetch()]).finally(() => setPulling(false))
            }}
            refreshing={pulling}
          />
        ) : undefined
      }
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
              {mine ? (address === active ? 'Your wallet, in use now' : mine.kind === 'connected' || mine.kind === 'local' ? 'Your own wallet' : 'A wallet you follow') : 'Someone else\'s wallet'}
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
      ) : holdings.isPending ? (
        <View className="gap-3">
          <LoadingSteps
            steps={[
              ...holdingSteps,
              {
                detail: activitySteps[1].detail,
                fraction: activitySteps[1].fraction,
                label: 'Recent transactions',
                state: activity.isPending ? 'working' : 'done',
              },
              { label: 'Profit and loss from CoinGecko', state: pnl.isPending ? 'working' : 'done' },
            ]}
            title="X-raying this wallet"
          />
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton className="h-16 w-full rounded-2xl" key={i} />
          ))}
        </View>
      ) : holdings.isError || !data ? (
        <View className="gap-3 rounded-3xl bg-surface p-4">
          <Text className="text-base text-foreground">Could not read this wallet right now.</Text>
          <Text className="text-sm leading-5 text-muted">The Solana network did not answer in time. Check your connection, then try again.</Text>
          <ActionButton icon="refresh" label="Try again" onPress={() => void holdings.refetch()} />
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
                loading={pnl.isPending}
                tone={realized === null || realized === 0 ? undefined : realized > 0 ? 'pass' : 'fail'}
                value={realized === null ? 'No data' : signed(realized)}
              />
              <Stat
                icon="trending-up-outline"
                label="Unrealized profit"
                loading={pnl.isPending}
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
              {list.slice(0, shown).map((h, index) => (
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
              {list.length > shown ? (
                <>
                  <ScanUiDivider />
                  <ShowMoreRow onPress={() => setShown((n) => n + HOLDINGS_PAGE * 2)} remaining={list.length - shown} />
                </>
              ) : null}
            </ScanUiSection>
          ) : (
            <View className="rounded-3xl bg-surface p-4">
              <Text className="text-base text-muted">This wallet holds no priced tokens on Solana.</Text>
            </View>
          )}

          {activity.isPending ? (
            <ActivityLoading address={address} />
          ) : history.length ? (
            <ScanUiSection
              collapseKey="xray-trades"
              icon="swap-vertical"
              note="Newest first, read live from Solana. Tap one to see it on Solscan."
              title="Recent activity"
            >
              {history.map((item, index) => (
                <Fragment key={item.signature}>
                  {index > 0 ? <ScanUiDivider /> : null}
                  <ActivityRow activity={item} />
                </Fragment>
              ))}
            </ScanUiSection>
          ) : activity.isError ? (
            <View className="gap-3 rounded-3xl bg-surface p-4">
              <Text className="text-base text-foreground">Could not read the recent activity.</Text>
              <ActionButton icon="refresh" label="Try again" onPress={() => void activity.refetch()} />
            </View>
          ) : (
            <View className="rounded-3xl bg-surface p-4">
              <Text className="text-base text-muted">No transactions for this wallet on Solana yet.</Text>
            </View>
          )}
          <Text className="text-xs text-muted">
            Holdings and activity read live from Solana. Names, logos, prices and profit provided by CoinGecko.
          </Text>
        </>
      )}
    </ScrollView>
  )
}
