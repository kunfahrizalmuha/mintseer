import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { type Href, useRouter } from 'expo-router'
import { Fragment, useState } from 'react'
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native'

import { apiGet } from '@/features/api/api-client'
import type { CgList, CgTokenAttributes } from '@/features/scan/data-access/coingecko-types'
import { fetchPools } from '@/features/discover/discover-feature'
import { clearRecentScans, type RecentScan, useRecentScans } from '@/features/scan/data-access/recent-scans'
import { formatAge, shortAddress } from '@/features/scan/util/format'
import { isPaymentLink } from '@/features/pay/data-access/solana-pay'
import { parseScanInput } from '@/features/scan/util/parse-scan-input'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { IconButton } from '@/features/shell/ui/icon-button'
import { FadeInItem, PressableScale } from '@/features/shell/ui/motion'
import { Text, TextInput } from '@/features/shell/ui/text'
import { TokenLogo } from '@/features/shell/ui/token-logo'
import { UpdateCard } from '@/features/update/update-card'

import { ScanUiIntroCarousel } from './ui/scan-ui-intro-carousel'
import { ScanUiDivider } from './ui/scan-ui-section'
import { ScanUiShortcuts } from './ui/scan-ui-shortcuts'
import { MONO } from './ui/scan-ui-tokens'
import { ScanUiVerdictPill } from './ui/scan-ui-verdict-pill'

// Real Solana tokens, so a first-time user can see a report without hunting for an address. Each visit shows a
// fresh mix: a few of these at random, the Seeker token next to an unlisted copy of it (a live example of what the
// copycat check catches), and tokens that are trending right now.
type Example = { mint: string; symbol: string; note: string; name: string }

const POOL: Example[] = [
  { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', name: 'Bonk', note: 'Large meme coin', symbol: 'BONK' },
  { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', name: 'Jupiter', note: 'Swap aggregator', symbol: 'JUP' },
  { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', name: 'USD Coin', note: 'Stablecoin', symbol: 'USDC' },
  { mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', name: 'Tether', note: 'Stablecoin', symbol: 'USDT' },
  { mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', name: 'dogwifhat', note: 'Meme coin', symbol: 'WIF' },
  { mint: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr', name: 'Popcat', note: 'Meme coin', symbol: 'POPCAT' },
  { mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL', name: 'Jito', note: 'Staking network', symbol: 'JTO' },
  { mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3', name: 'Pyth Network', note: 'Price data', symbol: 'PYTH' },
  { mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R', name: 'Raydium', note: 'Exchange token', symbol: 'RAY' },
  { mint: 'orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE', name: 'Orca', note: 'Exchange token', symbol: 'ORCA' },
  {
    mint: 'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So',
    name: 'Marinade staked SOL',
    note: 'Staked SOL',
    symbol: 'mSOL',
  },
  {
    mint: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn',
    name: 'Jito staked SOL',
    note: 'Staked SOL',
    symbol: 'JitoSOL',
  },
  { mint: '85VBFQZC9TZkfaptBWjvUw7YbZjy52A6mjtPGjstQAmQ', name: 'Wormhole', note: 'Bridge token', symbol: 'W' },
  { mint: 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof', name: 'Render', note: 'Computing network', symbol: 'RENDER' },
]
const SEEKER: Example = {
  mint: 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3',
  name: 'Seeker',
  note: 'The Seeker token',
  symbol: 'SKR',
}
const SEEKER_COPY: Example = {
  mint: '2Q1vCwW9hN2bcC8a8d4qhZgMyegMgZHPm2E6ivQpeyo2',
  name: 'Seeker copy',
  note: 'Spot the copy',
  symbol: 'SKR?',
}

function shuffled<T>(list: T[]): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// Three well-known tokens at random, with the Seeker pair dropped in at a random place.
function pickExamples(): Example[] {
  const picks = shuffled(POOL).slice(0, 3)
  picks.splice(Math.floor(Math.random() * (picks.length + 1)), 0, SEEKER, SEEKER_COPY)
  return picks
}

function RecentRow({ onPress, scan }: { scan: RecentScan; onPress: () => void }) {
  return (
    <Pressable
      accessibilityLabel={`Check ${scan.name} again`}
      accessibilityRole="button"
      android_ripple={{ color: '#80808026' }}
      className="min-h-16 flex-row items-center gap-3 px-4 py-3"
      onPress={onPress}
    >
      <TokenLogo mint={scan.mint} size={44} symbol={scan.symbol} uri={scan.imageUrl} />
      <View className="flex-1 gap-0.5">
        <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
          {scan.symbol} <Text className="text-sm font-normal text-muted">{scan.name}</Text>
        </Text>
        <Text className="text-xs text-muted" numberOfLines={1}>
          Checked {formatAge(new Date(scan.scannedAt).toISOString())} ago
        </Text>
      </View>
      <ScanUiVerdictPill level={scan.level} score={scan.score} />
    </Pressable>
  )
}

export function ScanFeatureEntry() {
  const router = useRouter()
  const { mutedColor, tintColor } = useTheme()
  // The full hint is cut off on narrow phones; the heading above already says to paste an address.
  const narrow = useWindowDimensions().width < 400
  const recent = useRecentScans()
  const [picks, setPicks] = useState(pickExamples)
  const [trendSeed, setTrendSeed] = useState(() => Math.random())
  // Tokens trending right now join the mix; they change through the day.
  const trending = useQuery({
    queryFn: () => fetchPools('trending_pools'),
    queryKey: ['explore', 'trending'],
    staleTime: 60_000,
  })
  const live: Example[] = (trending.data ?? [])
    .filter((row) => row.mint && !picks.some((p) => p.mint === row.mint))
    .map((row) => ({ mint: row.mint!, name: row.name, note: 'Trending now', symbol: row.symbol }))
  const offset = live.length > 3 ? Math.floor(trendSeed * (live.length - 2)) : 0
  const examples = [...picks, ...live.slice(offset, offset + 3)]
  const trendLogos = new Map((trending.data ?? []).map((row) => [row.mint, row.image]))
  const shuffle = () => {
    setPicks(pickExamples())
    setTrendSeed(Math.random())
  }
  // One batch lookup for the example logos.
  const logos = useQuery({
    queryFn: async () => {
      const doc = await apiGet<CgList<CgTokenAttributes>>(
        `/v1/cg/onchain/networks/solana/tokens/multi/${picks.map((e) => e.mint).join(',')}`,
      )
      return new Map((doc?.data ?? []).map((t) => [t.attributes.address, t.attributes.image_url]))
    },
    queryKey: ['example-logos', picks.map((e) => e.mint).join(',')],
    staleTime: 60 * 60_000,
  })
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  const openReport = (mint: string) => router.push({ params: { mint }, pathname: '/token/[mint]' })

  const submit = (value = text) => {
    if (isPaymentLink(value)) {
      setError(null)
      router.push(`/wallet/pay?url=${encodeURIComponent(value.trim())}` as Href)
      return
    }
    const parsed = parseScanInput(value)
    if (parsed.ok) {
      setError(null)
      openReport(parsed.mint)
      return
    }
    setError(
      parsed.reason === 'empty'
        ? 'Paste a token address first, or scan a QR code.'
        : 'No Solana address found. A token address is 32 to 44 letters and numbers.',
    )
  }

  const paste = async () => {
    const value = (await Clipboard.getStringAsync()).trim()
    if (!value) {
      setError('Your clipboard is empty. Copy a token address, then tap Paste.')
      return
    }
    setText(value)
    submit(value)
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-7 px-5 pt-2 pb-12"
      keyboardShouldPersistTaps="handled"
    >
      <UpdateCard />
      <ScanUiIntroCarousel />
      <FadeInItem className="gap-4 rounded-3xl bg-surface p-5">
        <View className="gap-1">
          <Text accessibilityRole="header" className="text-[28px] font-bold leading-9 tracking-tight text-foreground">
            Check a token
          </Text>
          <Text className="text-base leading-6 text-muted">
            Scan a QR code or paste an address. 19 checks, one plain answer.
          </Text>
        </View>
        <View
          className={`min-h-14 flex-row items-center gap-2 rounded-full bg-background pl-5 pr-1.5 ${error ? 'border border-fail' : ''}`}
        >
          <Ionicons color={mutedColor} name="search" size={20} />
          <TextInput
            accessibilityLabel="Token address or link"
            autoCapitalize="none"
            autoCorrect={false}
            className="min-h-14 flex-1 text-base text-foreground"
            onChangeText={(value) => {
              setText(value)
              if (error) setError(null)
            }}
            onSubmitEditing={() => submit()}
            placeholder={narrow ? 'Token address' : 'Paste a token address'}
            placeholderTextColor={mutedColor}
            returnKeyType="search"
            selectionColor={tintColor}
            style={text ? MONO : undefined}
            value={text}
          />
          <PressableScale
            accessibilityLabel="Scan a QR code"
            accessibilityRole="button"
            className="h-11 w-11 items-center justify-center rounded-full bg-surface-secondary"
            onPress={() => router.push('/camera')}
          >
            <Ionicons color={tintColor} name="scan" size={20} />
          </PressableScale>
        </View>
        {error ? (
          <Text accessibilityLiveRegion="polite" className="text-sm text-fail">
            {error}
          </Text>
        ) : null}
        <IconButton icon="shield-checkmark" label="Check token" onPress={() => submit()} size="lg" />
      </FadeInItem>

      <ScanUiShortcuts onPaste={() => void paste()} />

      {recent.length ? (
        <View className="gap-3">
          <View className="flex-row items-center justify-between">
            <Text accessibilityRole="header" className="text-xl font-semibold text-foreground">
              Recent checks
            </Text>
            <Pressable accessibilityRole="button" className="min-h-11 justify-center px-1" onPress={clearRecentScans}>
              <Text className="text-sm font-medium text-brand">Clear</Text>
            </Pressable>
          </View>
          <View className="overflow-hidden rounded-3xl bg-surface">
            {recent.slice(0, 6).map((scan, index) => (
              <Fragment key={scan.mint}>
                {index > 0 ? <ScanUiDivider /> : null}
                <FadeInItem index={index}>
                  <RecentRow onPress={() => openReport(scan.mint)} scan={scan} />
                </FadeInItem>
              </Fragment>
            ))}
          </View>
        </View>
      ) : null}

      <View className="gap-3">
        <View className="flex-row items-center justify-between gap-3">
          <View className="flex-1 gap-0.5">
            <Text accessibilityRole="header" className="text-xl font-semibold text-foreground">
              Try one
            </Text>
            <Text className="text-sm text-muted">Real tokens, a new mix every time.</Text>
          </View>
          <PressableScale
            accessibilityLabel="Show other tokens"
            accessibilityRole="button"
            className="min-h-11 flex-row items-center gap-1.5 rounded-full bg-surface px-4"
            onPress={shuffle}
          >
            <Ionicons color={tintColor} name="shuffle" size={18} />
            <Text className="text-sm font-semibold text-brand">Shuffle</Text>
          </PressableScale>
        </View>
        <ScrollView
          contentContainerClassName="gap-3"
          decelerationRate="fast"
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={152}
          style={{ marginHorizontal: -20 }}
          contentContainerStyle={{ paddingHorizontal: 20 }}
        >
          {examples.map((token, index) => (
            <FadeInItem index={index} key={token.mint}>
              <PressableScale
                accessibilityLabel={`Check ${token.name}`}
                accessibilityRole="button"
                className="w-36 gap-3 rounded-3xl bg-surface p-4"
                onPress={() => openReport(token.mint)}
              >
                <TokenLogo
                  mint={token.mint}
                  size={44}
                  symbol={token.symbol}
                  uri={logos.data?.get(token.mint) ?? trendLogos.get(token.mint)}
                />
                <View className="gap-0.5">
                  <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
                    {token.symbol}
                  </Text>
                  <Text className="text-xs text-muted" numberOfLines={1}>
                    {token.note}
                  </Text>
                </View>
                <Text className="text-xs text-muted" style={MONO}>
                  {shortAddress(token.mint)}
                </Text>
              </PressableScale>
            </FadeInItem>
          ))}
        </ScrollView>
      </View>

      <Text className="text-center text-xs text-muted">Data from CoinGecko, Jupiter and Solana.</Text>
    </ScrollView>
  )
}
