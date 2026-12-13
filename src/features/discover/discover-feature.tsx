import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { type Href, useRouter } from 'expo-router'
import { Skeleton } from 'heroui-native/skeleton'
import { Fragment, useEffect, useState, useSyncExternalStore } from 'react'
import { Image, Pressable, RefreshControl, ScrollView, View } from 'react-native'
import { apiGet } from '@/features/api/api-client'
import type { CgList, CgPoolAttributes, CgSearchTokenAttributes } from '@/features/scan/data-access/coingecko-types'
import {
  formatAge,
  formatCount,
  formatPrice,
  formatShortAge,
  formatSignedPercent,
  formatUsd,
  toNumber,
} from '@/features/scan/util/format'
import type { CheckStatus } from '@/features/scan/util/risk-rules'
import { NUMERIC, STATUS, statusColor } from '@/features/scan/ui/scan-ui-tokens'
import { openLink, ScanUiDivider } from '@/features/scan/ui/scan-ui-section'
import { IMAGE_HEADERS } from '@/features/shell/data-access/token-icons'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { IconButton } from '@/features/shell/ui/icon-button'
import { FadeInItem, PressableScale, PulseDot } from '@/features/shell/ui/motion'
import { TokenLogo } from '@/features/shell/ui/token-logo'
import { Text, TextInput } from '@/features/shell/ui/text'

type Tab = 'trending' | 'new' | 'top' | 'stocks' | 'news'
type Flag = { text: string; status: CheckStatus }
type Row = {
  key: string
  symbol: string
  name: string
  mint: string | null
  image: string | null
  price: number | null
  change: number | null
  meta: string
  flags: Flag[]
  href: Href
  buyers1h: number | null
  liquidity: number | null
}

const FIRST_PAGE = 10
const SOL_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

const TABS: { key: Tab; label: string; icon: React.ComponentProps<typeof Ionicons>['name']; note: string }[] = [
  { icon: 'flame-outline', key: 'trending', label: 'Trending', note: 'What Solana traders look at most right now.' },
  {
    icon: 'sparkles-outline',
    key: 'new',
    label: 'New',
    note: 'Pools opened in the last minutes. Most new tokens fail fast, so check before you buy.',
  },
  { icon: 'podium-outline', key: 'top', label: 'Top', note: 'Largest Solana ecosystem coins by market value.' },
  {
    icon: 'business-outline',
    key: 'stocks',
    label: 'Stocks',
    note: 'Tokenized stocks you can hold on Solana, priced against the real share.',
  },
  { icon: 'newspaper-outline', key: 'news', label: 'News', note: 'Latest crypto news and guides from CoinGecko.' },
]

// Quick flags from pool data only. The full 19-check report runs when the user opens a token.
function quickFlags(a: CgPoolAttributes, listed: boolean, isNewFeed: boolean): Flag[] {
  const flags: Flag[] = []
  const hours = a.pool_created_at ? (Date.now() - new Date(a.pool_created_at).getTime()) / 3_600_000 : null
  const liquidity = toNumber(a.reserve_in_usd)
  const tx = a.transactions?.h24
  // On the New tab every pool is young; the tab note already says so.
  if (!isNewFeed && hours !== null && hours < 6) flags.push({ status: 'fail', text: 'Under 6 hours old' })
  if (liquidity !== null && liquidity < 10_000) flags.push({ status: 'fail', text: 'Almost no pool money' })
  else if (liquidity !== null && liquidity < 100_000) flags.push({ status: 'warn', text: 'Thin pools' })
  if (tx && tx.buys + tx.sells > 20 && tx.buys / (tx.buys + tx.sells) < 0.35)
    flags.push({ status: 'warn', text: 'Mostly sells' })
  if (!listed && flags.length < 2) flags.push({ status: 'unknown', text: 'Not on CoinGecko' })
  return flags.slice(0, 2)
}

type PoolDoc = CgList<CgPoolAttributes, CgSearchTokenAttributes & { image_url?: string | null }>

function poolRows(doc: PoolDoc | null, isNewFeed: boolean): Row[] {
  const tokens = new Map((doc?.included ?? []).filter((x) => x.type === 'token').map((x) => [x.id, x.attributes]))
  const seen = new Set<string>()
  const rows: Row[] = []
  for (const pool of doc?.data ?? []) {
    const baseId = (pool.relationships?.base_token?.data as { id?: string } | null)?.id
    const token = baseId ? tokens.get(baseId) : undefined
    if (!token || seen.has(token.address)) continue
    seen.add(token.address)
    const a = pool.attributes
    const cap = toNumber(a.market_cap_usd) ?? toNumber(a.fdv_usd)
    const liquidity = toNumber(a.reserve_in_usd)
    const age = formatShortAge(a.pool_created_at)
    const meta = isNewFeed
      ? [age ? `${age} old` : null, `Pool ${formatUsd(liquidity)}`].filter(Boolean).join(' · ')
      : [cap ? `Market cap ${formatUsd(cap)}` : null, `Pool ${formatUsd(liquidity)}`].filter(Boolean).join(' · ')
    rows.push({
      buyers1h: a.transactions?.h1?.buyers ?? null,
      change: toNumber(a.price_change_percentage?.h24),
      flags: quickFlags(a, Boolean(token.coingecko_coin_id), isNewFeed),
      href: { params: { mint: token.address }, pathname: '/token/[mint]' } as Href,
      image: token.image_url ?? null,
      key: token.address,
      liquidity,
      meta,
      mint: token.address,
      name: token.name,
      price: toNumber(a.base_token_price_usd),
      symbol: token.symbol,
    })
  }
  return rows
}

export async function fetchPools(feed: 'trending_pools' | 'new_pools'): Promise<Row[]> {
  const doc = await apiGet<PoolDoc>(`/v1/cg/onchain/networks/solana/${feed}`, { include: 'base_token' })
  return poolRows(doc, feed === 'new_pools')
}

type Market = {
  id: string
  symbol: string
  name: string
  image: string
  current_price: number | null
  market_cap: number | null
  price_change_percentage_24h: number | null
}

async function fetchTop(): Promise<Row[]> {
  const list = await apiGet<Market[]>('/v1/cg/coins/markets', {
    category: 'solana-ecosystem',
    order: 'market_cap_desc',
    per_page: 50,
    vs_currency: 'usd',
  })
  return (list ?? []).map((c) => ({
    buyers1h: null,
    change: c.price_change_percentage_24h,
    flags: [],
    href: { params: { id: c.id, name: c.name }, pathname: '/coin/[id]' } as Href,
    image: c.image,
    key: c.id,
    liquidity: null,
    meta: `Market cap ${formatUsd(c.market_cap)}`,
    mint: null,
    name: c.name,
    price: c.current_price,
    symbol: c.symbol.toUpperCase(),
  }))
}

type Rwa = {
  id: string
  symbol: string
  name: string
  image: unknown
  tokenized_market_data?: { current_price?: number; price_change_percentage_24h?: number; market_cap?: number }
}

function rwaImage(image: unknown): string | null {
  if (typeof image === 'string') return image
  const obj = image as { large?: unknown; small?: unknown; thumb?: unknown } | null
  const pick = obj?.large ?? obj?.small ?? obj?.thumb
  return typeof pick === 'string' ? pick : null
}

async function fetchStocks(): Promise<Row[]> {
  const list = await apiGet<Rwa[]>('/v1/cg/rwas/markets', { asset_type: 'stock', per_page: 50 })
  return (list ?? []).map((r) => ({
    buyers1h: null,
    change: r.tokenized_market_data?.price_change_percentage_24h ?? null,
    flags: [],
    href: { params: { id: r.id }, pathname: '/stock/[id]' } as Href,
    image: rwaImage(r.image),
    key: r.id,
    liquidity: null,
    meta: `Tokenized ${formatUsd(r.tokenized_market_data?.market_cap ?? null)}`,
    mint: null,
    name: r.name,
    price: r.tokenized_market_data?.current_price ?? null,
    symbol: r.symbol.toUpperCase(),
  }))
}

type News = {
  title: string
  url: string
  image: string | null
  source_name: string
  posted_at: string
}

function useFeed(tab: Tab) {
  return useQuery({
    enabled: tab !== 'news',
    queryFn: () =>
      tab === 'trending'
        ? fetchPools('trending_pools')
        : tab === 'new'
          ? fetchPools('new_pools')
          : tab === 'top'
            ? fetchTop()
            : fetchStocks(),
    queryKey: ['explore', tab],
    staleTime: 60_000,
  })
}

function useNews(enabled: boolean) {
  return useQuery({
    enabled,
    queryFn: async () => (await apiGet<News[]>('/v1/cg/news', { per_page: 20 })) ?? [],
    queryKey: ['news'],
    staleTime: 5 * 60_000,
  })
}

// Name or symbol search across Solana pools. Results are grouped by token, largest pools first.
function useTokenSearch(query: string) {
  return useQuery({
    enabled: query.length >= 2 && !SOL_ADDRESS.test(query),
    queryFn: async () => {
      const doc = await apiGet<PoolDoc>('/v1/cg/onchain/search/pools', {
        include: 'base_token',
        network: 'solana',
        query,
      })
      // The same symbol is often copied; the token with the most pool money comes first.
      return poolRows(doc, false)
        .sort((a, b) => (b.liquidity ?? 0) - (a.liquidity ?? 0))
        .slice(0, 20)
    },
    queryKey: ['explore-search', query],
    staleTime: 60_000,
  })
}

function ListSkeleton({ rows = 7 }: { rows?: number }) {
  return (
    <View accessibilityLabel="Loading" accessibilityRole="progressbar" className="gap-5 pt-2">
      {Array.from({ length: rows }, (_, i) => (
        <View className="flex-row items-center gap-3" key={i}>
          <Skeleton className="h-11 w-11 rounded-full" />
          <View className="flex-1 gap-2">
            <Skeleton className="h-4 w-32 rounded-md" />
            <Skeleton className="h-3 w-44 rounded-md" />
          </View>
          <View className="items-end gap-2">
            <Skeleton className="h-4 w-16 rounded-md" />
            <Skeleton className="h-3 w-10 rounded-md" />
          </View>
        </View>
      ))}
    </View>
  )
}

function changeClass(change: number | null) {
  return change === null || change === 0
    ? 'text-muted'
    : change > 0
      ? 'text-pass'
      : 'text-fail'
}

function ChangeText({ change, className = 'text-xs' }: { change: number | null; className?: string }) {
  return (
    <Text className={`${className} ${changeClass(change)}`} style={NUMERIC}>
      {change !== null && change !== 0 ? (change > 0 ? '▲ ' : '▼ ') : ''}
      {formatSignedPercent(change)}
    </Text>
  )
}

const WORST: CheckStatus[] = ['fail', 'warn', 'unknown', 'pass']

function MarketRow({ rank, row }: { row: Row; rank?: number }) {
  const router = useRouter()
  const { isLight } = useTheme()
  const worst = WORST.find((status) => row.flags.some((f) => f.status === status))
  return (
    <Pressable
      accessibilityHint="Opens the full check"
      accessibilityRole="button"
      android_ripple={{ color: '#80808033' }}
      className="min-h-16 flex-row items-center gap-3 px-4 py-3"
      onPress={() => router.push(row.href)}
    >
      <TokenLogo mint={row.mint} rank={rank} size={44} symbol={row.symbol} uri={row.image} />
      <View className="flex-1 gap-0.5">
        <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
          {row.symbol} <Text className="text-sm font-normal text-muted">{row.name}</Text>
        </Text>
        <Text className="text-xs text-muted" numberOfLines={1} style={NUMERIC}>
          {row.meta}
        </Text>
        {row.flags.length && worst ? (
          <View className="flex-row items-center gap-1">
            <Ionicons
              color={statusColor(worst, isLight)}
              name={worst === 'fail' ? 'alert-circle' : worst === 'warn' ? 'warning' : 'help-circle'}
              size={12}
            />
            <Text className={`flex-1 text-xs ${STATUS[worst].textClass}`} numberOfLines={1}>
              {row.flags.map((f) => f.text).join(' · ')}
            </Text>
          </View>
        ) : null}
      </View>
      <View className="items-end gap-0.5">
        <Text className="text-sm font-semibold text-foreground" style={NUMERIC}>
          {formatPrice(row.price)}
        </Text>
        <ChangeText change={row.change} />
      </View>
    </Pressable>
  )
}

// The few tokens drawing the most buyers this hour, as large swipeable cards.
function HotCarousel({ rows }: { rows: Row[] }) {
  const router = useRouter()
  const hot = [...rows]
    .filter((r) => (r.buyers1h ?? 0) > 0)
    .sort((a, b) => (b.buyers1h ?? 0) - (a.buyers1h ?? 0))
    .slice(0, 6)
  if (hot.length < 2) return null
  return (
    <View className="gap-3">
      <View className="flex-row items-end justify-between px-4">
        <View className="gap-0.5">
          <Text accessibilityRole="header" className="text-[19px] font-semibold text-foreground">
            Hot right now
          </Text>
          <Text className="text-sm text-muted">Most buyers in the last hour</Text>
        </View>
        <PulseDot />
      </View>
      <ScrollView
        contentContainerClassName="gap-3 px-4"
        decelerationRate="fast"
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={252}
      >
        {hot.map((row, index) => (
          <FadeInItem index={index} key={row.key}>
            <PressableScale
              accessibilityLabel={`${row.symbol}, ${formatCount(row.buyers1h)} buyers in the last hour`}
              accessibilityRole="button"
              className="w-60 gap-3 rounded-3xl bg-surface p-4"
              onPress={() => router.push(row.href)}
            >
              <View className="flex-row items-center gap-3">
                <TokenLogo mint={row.mint} size={40} symbol={row.symbol} uri={row.image} />
                <View className="flex-1">
                  <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
                    {row.symbol}
                  </Text>
                  <Text className="text-xs text-muted" numberOfLines={1} style={NUMERIC}>
                    {formatPrice(row.price)}
                  </Text>
                </View>
                <View
                  className={`rounded-md px-1.5 py-0.5 ${row.change !== null && row.change < 0 ? 'bg-red-500/15' : 'bg-emerald-500/15'}`}
                >
                  <Text className={`text-xs font-semibold ${changeClass(row.change)}`} style={NUMERIC}>
                    {formatSignedPercent(row.change)}
                  </Text>
                </View>
              </View>
              <View className="h-px bg-surface-secondary" />
              <View className="flex-row items-center gap-2">
                <PulseDot />
                <Text className="text-sm text-muted" style={NUMERIC}>
                  <Text className="font-semibold text-foreground">
                    {formatCount(row.buyers1h)}
                  </Text>{' '}
                  buyers in 1h
                </Text>
              </View>
            </PressableScale>
          </FadeInItem>
        ))}
      </ScrollView>
    </View>
  )
}

function RowList({ ranked, rows }: { rows: Row[]; ranked: boolean }) {
  const [showAll, setShowAll] = useState(false)
  const visible = showAll ? rows : rows.slice(0, FIRST_PAGE)
  return (
    <View className="gap-3">
      <View className="overflow-hidden rounded-3xl bg-surface">
        {visible.map((row, index) => (
          <Fragment key={row.key}>
            {index > 0 ? <ScanUiDivider /> : null}
            <FadeInItem index={index % FIRST_PAGE}>
              <MarketRow rank={ranked && index < 3 ? index + 1 : undefined} row={row} />
            </FadeInItem>
          </Fragment>
        ))}
      </View>
      {rows.length > FIRST_PAGE ? (
        <IconButton
          icon={showAll ? 'chevron-up' : 'chevron-down'}
          label={showAll ? 'Show less' : `Show ${rows.length - FIRST_PAGE} more`}
          onPress={() => setShowAll((v) => !v)}
          size="md"
          variant="secondary"
        />
      ) : null}
    </View>
  )
}

function NewsList({ items }: { items: News[] }) {
  const { mutedColor } = useTheme()
  const [lead, ...rest] = items
  if (!lead) return null
  return (
    <View className="gap-4">
      <FadeInItem>
        <PressableScale
          accessibilityHint="Opens the article"
          accessibilityRole="link"
          className="overflow-hidden rounded-3xl bg-surface"
          onPress={() => openLink(lead.url)}
        >
          {lead.image ? (
            <Image
              className="h-44 w-full bg-surface-secondary"
              resizeMode="cover"
              source={{ headers: IMAGE_HEADERS, uri: lead.image }}
            />
          ) : null}
          <View className="gap-1 p-3">
            <Text className="text-base font-semibold leading-6 text-foreground" numberOfLines={3}>
              {lead.title}
            </Text>
            <Text className="text-xs text-muted" numberOfLines={1}>
              {lead.source_name} · {formatAge(lead.posted_at)} ago
            </Text>
          </View>
        </PressableScale>
      </FadeInItem>
      {rest.map((n, index) => (
        <FadeInItem index={index + 1} key={n.url}>
          <PressableScale
            accessibilityHint="Opens the article"
            accessibilityRole="link"
            className="flex-row gap-3"
            onPress={() => openLink(n.url)}
          >
            <View className="flex-1 justify-between gap-1">
              <Text className="text-sm font-semibold leading-5 text-foreground" numberOfLines={3}>
                {n.title}
              </Text>
              <Text className="text-xs text-muted" numberOfLines={1}>
                {n.source_name} · {formatAge(n.posted_at)} ago
              </Text>
            </View>
            {n.image ? (
              <Image className="h-20 w-24 rounded-xl bg-surface-secondary" source={{ headers: IMAGE_HEADERS, uri: n.image }} />
            ) : (
              <View className="h-20 w-24 items-center justify-center rounded-xl bg-surface-secondary">
                <Ionicons color={mutedColor} name="newspaper-outline" size={24} />
              </View>
            )}
          </PressableScale>
        </FadeInItem>
      ))}
    </View>
  )
}

function ErrorBox({ onRetry }: { onRetry: () => void }) {
  return (
    <View className="gap-3 rounded-3xl bg-surface p-4">
      <View className="flex-row items-center gap-2">
        <Ionicons color="#B45309" name="cloud-offline-outline" size={20} />
        <Text className="flex-1 text-base text-foreground">
          Could not load this list. Check your connection.
        </Text>
      </View>
      <IconButton icon="refresh" label="Try again" onPress={onRetry} />
    </View>
  )
}

function SearchResults({ query }: { query: string }) {
  const router = useRouter()
  const search = useTokenSearch(query)
  if (SOL_ADDRESS.test(query)) {
    return (
      <View className="px-4">
        <IconButton
          icon="shield-checkmark-outline"
          label="Check this address"
          onPress={() => router.push({ params: { mint: query }, pathname: '/token/[mint]' })}
        />
      </View>
    )
  }
  if (query.length < 2) {
    return <Text className="px-4 text-sm text-muted">Type at least two letters.</Text>
  }
  return (
    <View className="gap-3 px-4">
      {search.isPending ? (
        <ListSkeleton rows={5} />
      ) : search.isError ? (
        <ErrorBox onRetry={() => void search.refetch()} />
      ) : search.data?.length ? (
        <RowList ranked={false} rows={search.data} />
      ) : (
        <View className="items-center gap-2 py-8">
          <Ionicons color="#737373" name="search-outline" size={28} />
          <Text className="text-center text-base text-muted">
            No Solana token matches &quot;{query}&quot;.
          </Text>
        </View>
      )}
      <Text className="text-xs text-muted">Search results provided by CoinGecko.</Text>
    </View>
  )
}

// Shortcuts elsewhere in the app can ask Explore to open on a given tab.
let wanted: { tab: Tab; n: number } | null = null
const tabListeners = new Set<() => void>()
export function showExploreTab(tab: Tab) {
  wanted = { n: (wanted?.n ?? 0) + 1, tab }
  tabListeners.forEach((l) => l())
}

export function DiscoverFeature() {
  const [tab, setTab] = useState<Tab>(() => wanted?.tab ?? 'trending')
  const request = useSyncExternalStore(
    (l) => {
      tabListeners.add(l)
      return () => tabListeners.delete(l)
    },
    () => wanted,
  )
  const [seen, setSeen] = useState(() => wanted?.n ?? 0)
  if (request && request.n !== seen) {
    setSeen(request.n)
    setTab(request.tab)
  }
  const [input, setInput] = useState('')
  const [query, setQuery] = useState('')
  const { mutedColor, onAccentColor, tintColor } = useTheme()
  const feed = useFeed(tab)
  const news = useNews(tab === 'news')
  const active = TABS.find((t) => t.key === tab)!
  const loading = tab === 'news' ? news.isPending : feed.isPending
  const failed = tab === 'news' ? news.isError : feed.isError
  const refetch = () => void (tab === 'news' ? news.refetch() : feed.refetch())
  const searching = input.trim().length > 0

  // Searches wait for a short pause in typing, so each keystroke does not cost a request.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 350)
    return () => clearTimeout(timer)
  }, [input])

  return (
    <View className="flex-1 bg-background">
      <View className="gap-2 border-b border-border pb-2 pt-1">
        <View className="mx-4 min-h-11 flex-row items-center gap-2 rounded-full bg-surface px-4">
          <Ionicons color={mutedColor} name="search" size={18} />
          <TextInput
            accessibilityLabel="Search Solana tokens"
            autoCapitalize="none"
            autoCorrect={false}
            className="min-h-11 flex-1 text-base text-foreground"
            onChangeText={setInput}
            placeholder="Search tokens by name or symbol"
            placeholderTextColor={mutedColor}
            returnKeyType="search"
            selectionColor={tintColor}
            value={input}
          />
          {searching ? (
            <Pressable
              accessibilityLabel="Clear search"
              accessibilityRole="button"
              className="h-11 w-8 items-center justify-center"
              hitSlop={8}
              onPress={() => setInput('')}
            >
              <Ionicons color={mutedColor} name="close-circle" size={20} />
            </Pressable>
          ) : null}
        </View>
        {searching ? null : (
          <ScrollView
            accessibilityRole="tablist"
            contentContainerClassName="gap-2 px-4"
            horizontal
            showsHorizontalScrollIndicator={false}
          >
            {TABS.map((t) => {
              const selected = t.key === tab
              return (
                <PressableScale
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  className={`min-h-10 flex-row items-center gap-2 rounded-full border px-4 ${selected ? 'border-accent bg-accent' : 'border-border'}`}
                  key={t.key}
                  onPress={() => setTab(t.key)}
                >
                  <Ionicons
                    color={selected ? onAccentColor : mutedColor}
                    name={t.icon}
                    size={16}
                  />
                  <Text
                    className={`text-sm font-medium ${selected ? 'text-accent-foreground' : 'text-foreground'}`}
                  >
                    {t.label}
                  </Text>
                </PressableScale>
              )
            })}
          </ScrollView>
        )}
      </View>
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-5 pb-10 pt-4"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          searching ? undefined : (
            <RefreshControl onRefresh={refetch} refreshing={tab === 'news' ? news.isRefetching : feed.isRefetching} />
          )
        }
      >
        {searching ? (
          <SearchResults query={query} />
        ) : (
          <>
            {tab === 'trending' && feed.data ? <HotCarousel rows={feed.data} /> : null}
            <View className="gap-3 px-4">
              <Text className="text-sm text-muted">{active.note}</Text>
              {loading ? (
                <ListSkeleton />
              ) : failed ? (
                <ErrorBox onRetry={refetch} />
              ) : tab === 'news' ? (
                <NewsList items={news.data ?? []} />
              ) : (
                <RowList key={tab} ranked={tab === 'trending' || tab === 'top'} rows={feed.data ?? []} />
              )}
              <Text className="text-xs text-muted">
                {tab === 'news'
                  ? 'News provided by CoinGecko.'
                  : 'Market data provided by CoinGecko. Tap any token for the full check.'}
              </Text>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  )
}
