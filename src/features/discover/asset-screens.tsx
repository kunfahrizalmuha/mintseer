import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Skeleton } from 'heroui-native/skeleton'
import { Fragment } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { apiGet } from '@/features/api/api-client'
import { WSOL_MINT } from '@/features/scan/data-access/fetch-token-facts'
import { formatPrice, formatSignedPercent, formatUsd, shortAddress } from '@/features/scan/util/format'
import { ScanUiDivider, ScanUiSection, ScanUiStatRow } from '@/features/scan/ui/scan-ui-section'
import { MONO, NUMERIC } from '@/features/scan/ui/scan-ui-tokens'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { TokenLogo } from '@/features/shell/ui/token-logo'
import { Text } from '@/features/shell/ui/text'

function Loading() {
  return (
    <View accessibilityRole="progressbar" className="gap-4">
      <View className="flex-row items-center gap-3">
        <Skeleton className="h-14 w-14 rounded-full" />
        <View className="flex-1 gap-2">
          <Skeleton className="h-6 w-40 rounded-md" />
          <Skeleton className="h-4 w-24 rounded-md" />
        </View>
      </View>
      <Skeleton className="h-40 w-full rounded-xl" />
    </View>
  )
}

function Header({
  change,
  image,
  name,
  price,
  symbol,
}: {
  image: string | null
  name: string
  symbol: string
  price: number | null
  change: number | null
}) {
  return (
    <View className="flex-row items-center gap-3">
      <TokenLogo size={56} symbol={symbol} uri={image} />
      <View className="flex-1">
        <Text className="text-[23px] font-semibold text-foreground" numberOfLines={1}>
          {name}
        </Text>
        <Text className="text-base text-muted" style={NUMERIC}>
          {symbol.toUpperCase()} · {formatPrice(price)}{' '}
          <Text
            className={
              change === null
                ? ''
                : change >= 0
                  ? 'text-pass'
                  : 'text-fail'
            }
          >
            {formatSignedPercent(change)}
          </Text>
        </Text>
      </View>
    </View>
  )
}

type CoinDoc = {
  id: string
  symbol: string
  name: string
  image?: { large?: string }
  platforms?: Record<string, string>
  description?: { en?: string }
  market_data?: {
    current_price?: { usd?: number }
    market_cap?: { usd?: number }
    total_volume?: { usd?: number }
    price_change_percentage_24h?: number
    ath?: { usd?: number }
    circulating_supply?: number
  }
}

export function CoinScreen({ id }: { id: string }) {
  const router = useRouter()
  const coin = useQuery({
    queryFn: () =>
      apiGet<CoinDoc>(`/v1/cg/coins/${id}`, {
        community_data: false,
        developer_data: false,
        localization: false,
        tickers: false,
      }),
    queryKey: ['coin', id],
    staleTime: 5 * 60_000,
  })
  const c = coin.data
  const mint = id === 'solana' ? WSOL_MINT : c?.platforms?.solana || null
  const m = c?.market_data

  return (
    <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-6 px-4 pt-4 pb-10">
      {coin.isPending ? (
        <Loading />
      ) : !c ? (
        <Text className="text-base text-muted">Could not load this coin.</Text>
      ) : (
        <>
          <Header
            change={m?.price_change_percentage_24h ?? null}
            image={c.image?.large ?? null}
            name={c.name}
            price={m?.current_price?.usd ?? null}
            symbol={c.symbol}
          />
          {mint ? (
            <View className="flex-row gap-3">
              <Button
                className="flex-1"
                onPress={() => router.push({ params: { mint }, pathname: '/token/[mint]' })}
                size="lg"
              >
                Full check
              </Button>
              <Button
                className="flex-1"
                onPress={() => router.push({ params: { mint, side: 'buy' }, pathname: '/trade/[mint]' })}
                size="lg"
                variant="secondary"
              >
                Buy
              </Button>
            </View>
          ) : (
            <Text className="text-sm text-muted">
              This coin has no Solana token, so it cannot be checked or traded here.
            </Text>
          )}
          <ScanUiSection title="Market">
            <ScanUiStatRow label="Market value" value={formatUsd(m?.market_cap?.usd ?? null)} />
            <ScanUiDivider />
            <ScanUiStatRow label="Traded in 24 hours" value={formatUsd(m?.total_volume?.usd ?? null)} />
            <ScanUiDivider />
            <ScanUiStatRow label="All-time high" value={formatPrice(m?.ath?.usd ?? null)} />
          </ScanUiSection>
          {c.description?.en ? (
            <ScanUiSection title="About">
              <Text className="p-4 text-sm leading-5 text-muted" numberOfLines={8}>
                {c.description.en.replace(/<[^>]+>/g, '')}
              </Text>
            </ScanUiSection>
          ) : null}
          <Text className="text-xs text-muted">Data provided by CoinGecko.</Text>
        </>
      )}
    </ScrollView>
  )
}

type RwaDoc = {
  id: string
  symbol: string
  name: string
  image: string | { thumb?: string; small?: string; large?: string } | null
  tokens?: { id: string; symbol: string; name: string; platforms?: Record<string, string> }[]
}
type RwaMarket = {
  tokenized_market_data?: {
    current_price?: number
    price_change_percentage_24h?: number
    market_cap?: number
    total_volume?: number
  }
}

export function StockScreen({ id }: { id: string }) {
  const router = useRouter()
  const { mutedColor } = useTheme()
  const detail = useQuery({
    queryFn: () => apiGet<RwaDoc>(`/v1/cg/rwas/${id}`, { tokens: true }),
    queryKey: ['rwa', id],
    staleTime: 5 * 60_000,
  })
  const market = useQuery({
    queryFn: async () => (await apiGet<RwaMarket[]>('/v1/cg/rwas/markets', { ids: id }))?.[0] ?? null,
    queryKey: ['rwa-market', id],
    staleTime: 2 * 60_000,
  })
  const d = detail.data
  const image = typeof d?.image === 'string' ? d.image : (d?.image?.large ?? d?.image?.small ?? null)
  const t = market.data?.tokenized_market_data
  const onSolana = (d?.tokens ?? []).filter((token) => token.platforms?.solana)

  return (
    <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-6 px-4 pt-4 pb-10">
      {detail.isPending ? (
        <Loading />
      ) : !d ? (
        <Text className="text-base text-muted">Could not load this asset.</Text>
      ) : (
        <>
          <Header
            change={t?.price_change_percentage_24h ?? null}
            image={image}
            name={d.name}
            price={t?.current_price ?? null}
            symbol={d.symbol}
          />
          <ScanUiSection title="Tokenized market">
            <ScanUiStatRow label="Tokenized value" value={formatUsd(t?.market_cap ?? null)} />
            <ScanUiDivider />
            <ScanUiStatRow label="Traded in 24 hours" value={formatUsd(t?.total_volume ?? null)} />
          </ScanUiSection>
          <ScanUiSection
            note={
              onSolana.length
                ? 'Each issuer wraps the share in its own token. Check one, then buy it with your wallet.'
                : undefined
            }
            title={`On Solana (${onSolana.length})`}
          >
            {onSolana.length ? (
              onSolana.map((token, index) => (
                <Fragment key={token.id}>
                  {index > 0 ? <ScanUiDivider /> : null}
                  <Pressable
                    accessibilityRole="button"
                    android_ripple={{ color: '#80808033' }}
                    className="min-h-14 flex-row items-center gap-3 px-4 py-3"
                    onPress={() =>
                      router.push({ params: { mint: token.platforms!.solana! }, pathname: '/token/[mint]' })
                    }
                  >
                    <TokenLogo mint={token.platforms!.solana!} size={36} symbol={token.symbol} uri={image} />
                    <View className="flex-1">
                      <Text className="text-base font-medium text-foreground">{token.name}</Text>
                      <Text className="text-xs text-muted" style={MONO}>
                        {token.symbol.toUpperCase()} · {shortAddress(token.platforms!.solana!)}
                      </Text>
                    </View>
                    <Ionicons color={mutedColor} name="chevron-forward" size={16} />
                  </Pressable>
                </Fragment>
              ))
            ) : (
              <Text className="p-4 text-sm text-muted">
                No Solana token for this asset yet.
              </Text>
            )}
          </ScanUiSection>
          <Text className="text-xs text-muted">Real-world asset data provided by CoinGecko.</Text>
        </>
      )}
    </ScrollView>
  )
}
