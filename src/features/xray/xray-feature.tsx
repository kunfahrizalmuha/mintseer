import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Skeleton } from 'heroui-native/skeleton'
import { Fragment } from 'react'
import { Pressable, RefreshControl, ScrollView, View } from 'react-native'
import { apiGet } from '@/features/api/api-client'
import { formatPrice, formatSignedPercent, formatUsd, toNumber } from '@/features/scan/util/format'
import { isSolanaAddress } from '@/features/scan/util/parse-scan-input'
import { ScanUiAddress, ScanUiDivider, ScanUiSection } from '@/features/scan/ui/scan-ui-section'
import { NUMERIC } from '@/features/scan/ui/scan-ui-tokens'
import { Text } from '@/features/shell/ui/text'

type Balance = {
  address: string
  name: string
  symbol: string
  token_type: string
  coingecko_coin_id: string | null
  balance: string
  price_usd: string | null
  value_usd: string | null
  h24_price_change_percentage: string | null
  total_reserve_in_usd: string | null
}
type BalancesDoc = {
  data?: { attributes?: { total_value_usd?: string; total_holdings?: number; balances?: Balance[] } }
}
type PnlDoc = {
  data?: { attributes?: { total_realized_pnl_usd?: number | string; total_unrealized_pnl_usd?: number | string } }
}

// A holding is hard to sell when it is worth more than a tenth of all the money in its pools.
function exitRisk(b: Balance): string | null {
  const value = toNumber(b.value_usd) ?? 0
  const reserve = toNumber(b.total_reserve_in_usd)
  if (b.token_type === 'native') return null
  if (reserve !== null && reserve < 10_000 && value > 1) return 'Almost no pool money'
  if (reserve !== null && value > reserve * 0.1) return 'Hard to sell all at once'
  if (!b.coingecko_coin_id && value > 1) return 'Not on CoinGecko'
  return null
}

export function XrayFeature({ address }: { address: string }) {
  const router = useRouter()
  const valid = isSolanaAddress(address)
  const query = useQuery({
    enabled: valid,
    queryFn: async () => {
      const [balances, pnl] = await Promise.all([
        apiGet<BalancesDoc>(`/v1/cg/onchain/wallets/${address}/balances`, {
          networks: 'solana',
          per_page: 50,
          sort: 'value_usd_desc',
        }),
        apiGet<PnlDoc>(`/v1/cg/onchain/wallets/${address}/pnl`, { networks: 'solana' }).catch(() => null),
      ])
      return { balances: balances?.data?.attributes, pnl: pnl?.data?.attributes }
    },
    queryKey: ['xray', address],
    staleTime: 60_000,
  })

  const list = (query.data?.balances?.balances ?? []).filter((b) => (toNumber(b.value_usd) ?? 0) >= 0.01)
  const risky = list.filter((b) => exitRisk(b))
  const realized = toNumber(query.data?.pnl?.total_realized_pnl_usd ?? null)
  const unrealized = toNumber(query.data?.pnl?.total_unrealized_pnl_usd ?? null)

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-6 px-4 pt-4 pb-10"
      refreshControl={<RefreshControl onRefresh={() => void query.refetch()} refreshing={query.isRefetching} />}
    >
      <View className="gap-1">
        <Text accessibilityRole="header" className="text-[23px] font-semibold text-foreground">
          Wallet X-ray
        </Text>
        {valid ? <ScanUiAddress address={address} label="Copy wallet address" /> : null}
      </View>

      {!valid ? (
        <Text className="text-base text-muted">This is not a Solana wallet address.</Text>
      ) : query.isPending ? (
        <View accessibilityLabel="Reading the wallet" accessibilityRole="progressbar" className="gap-3">
          <Skeleton className="h-24 w-full rounded-xl" />
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton className="h-14 w-full rounded-xl" key={i} />
          ))}
        </View>
      ) : query.isError ? (
        <View className="gap-3 rounded-3xl bg-surface p-4">
          <Text className="text-base text-foreground">
            Could not read this wallet right now.
          </Text>
          <Button onPress={() => void query.refetch()}>Try again</Button>
        </View>
      ) : (
        <>
          <View className="gap-2 rounded-3xl bg-surface p-4">
            <Text className="text-sm text-muted">Total value on Solana</Text>
            <Text className="text-[33px] font-semibold text-foreground" style={NUMERIC}>
              {formatUsd(toNumber(query.data.balances?.total_value_usd ?? null) ?? 0)}
            </Text>
            <Text className="text-sm text-muted" style={NUMERIC}>
              {list.length} holdings shown
              {realized !== null || unrealized !== null
                ? ` · realized ${formatUsd(realized ?? 0)} · unrealized ${formatUsd(unrealized ?? 0)}`
                : ''}
            </Text>
            <Text
              className={`text-sm font-medium ${risky.length ? 'text-caution' : 'text-pass'}`}
            >
              {risky.length
                ? `${risky.length} holding${risky.length === 1 ? '' : 's'} may be hard to sell or unverified.`
                : 'No holding stands out as hard to sell.'}
            </Text>
          </View>
          {list.length ? (
            <ScanUiSection note="Largest first. Tap a token for its full check." title="Holdings">
              {list.map((b, index) => {
                const flag = exitRisk(b)
                const change = toNumber(b.h24_price_change_percentage)
                return (
                  <Fragment key={b.address}>
                    {index > 0 ? <ScanUiDivider /> : null}
                    <Pressable
                      accessibilityRole="button"
                      android_ripple={{ color: '#80808033' }}
                      className="min-h-14 flex-row items-center gap-3 px-4 py-3"
                      disabled={b.token_type === 'native'}
                      onPress={() => router.push({ params: { mint: b.address }, pathname: '/token/[mint]' })}
                    >
                      <View className="flex-1 gap-0.5">
                        <Text className="text-base font-medium text-foreground" numberOfLines={1}>
                          {b.symbol} <Text className="font-normal text-muted">{b.name}</Text>
                        </Text>
                        {flag ? (
                          <Text className="text-xs text-caution">{flag}</Text>
                        ) : (
                          <Text className="text-xs text-muted" style={NUMERIC}>
                            {formatPrice(toNumber(b.price_usd))} · {formatSignedPercent(change)} 24h
                          </Text>
                        )}
                      </View>
                      <Text className="text-base font-medium text-foreground" style={NUMERIC}>
                        {formatUsd(toNumber(b.value_usd))}
                      </Text>
                    </Pressable>
                  </Fragment>
                )
              })}
            </ScanUiSection>
          ) : (
            <Text className="text-base text-muted">
              This wallet holds no priced tokens on Solana.
            </Text>
          )}
          <Text className="text-xs text-muted">Balances, prices and PnL provided by CoinGecko.</Text>
        </>
      )}
    </ScrollView>
  )
}
