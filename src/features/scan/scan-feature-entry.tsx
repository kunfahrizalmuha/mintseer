import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { type Href, useRouter } from 'expo-router'
import { Fragment, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'

import { apiGet } from '@/features/api/api-client'
import type { CgList, CgTokenAttributes } from '@/features/scan/data-access/coingecko-types'
import { clearRecentScans, type RecentScan, useRecentScans } from '@/features/scan/data-access/recent-scans'
import { formatAge, shortAddress } from '@/features/scan/util/format'
import { parseScanInput } from '@/features/scan/util/parse-scan-input'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { IconButton } from '@/features/shell/ui/icon-button'
import { FadeInItem, PressableScale } from '@/features/shell/ui/motion'
import { Text, TextInput } from '@/features/shell/ui/text'
import { TokenLogo } from '@/features/shell/ui/token-logo'
import { UpdateCard } from '@/features/update/update-card'

import { ScanUiIntroCarousel } from './ui/scan-ui-intro-carousel'
import { ScanUiDivider } from './ui/scan-ui-section'
import { MONO } from './ui/scan-ui-tokens'
import { ScanUiVerdictPill } from './ui/scan-ui-verdict-pill'

// Real Solana tokens, so a first-time user can see a report without hunting for an address. The second SKR is
// an unlisted token that copies the Seeker token's name: a live example of what the copycat check catches.
const EXAMPLES = [
  { mint: 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3', name: 'Seeker', note: 'The Seeker token', symbol: 'SKR' },
  { mint: '2Q1vCwW9hN2bcC8a8d4qhZgMyegMgZHPm2E6ivQpeyo2', name: 'Seeker copy', note: 'Spot the copy', symbol: 'SKR?' },
  { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', name: 'Bonk', note: 'Large meme coin', symbol: 'BONK' },
  { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', name: 'Jupiter', note: 'Swap aggregator', symbol: 'JUP' },
  { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', name: 'USD Coin', note: 'Stablecoin', symbol: 'USDC' },
]

type IconName = React.ComponentProps<typeof Ionicons>['name']

function QuickAction({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { foregroundColor } = useTheme()
  return (
    <PressableScale accessibilityLabel={label} accessibilityRole="button" className="flex-1 items-center gap-2" onPress={onPress}>
      <View className="h-14 w-14 items-center justify-center rounded-full bg-surface">
        <Ionicons color={foregroundColor} name={icon} size={24} />
      </View>
      <Text className="text-xs font-medium text-foreground" numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  )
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
  const recent = useRecentScans()
  // One batch lookup for the example logos.
  const logos = useQuery({
    queryFn: async () => {
      const doc = await apiGet<CgList<CgTokenAttributes>>(
        `/v1/cg/onchain/networks/solana/tokens/multi/${EXAMPLES.map((e) => e.mint).join(',')}`,
      )
      return new Map((doc?.data ?? []).map((t) => [t.attributes.address, t.attributes.image_url]))
    },
    queryKey: ['example-logos'],
    staleTime: 60 * 60_000,
  })
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  const openReport = (mint: string) => router.push({ params: { mint }, pathname: '/token/[mint]' })

  const submit = (value = text) => {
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
            19 safety checks in plain words, before you buy.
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
            placeholder="Paste a token address"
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

      <View className="flex-row">
        <QuickAction icon="clipboard-outline" label="Paste" onPress={() => void paste()} />
        <QuickAction icon="qr-code-outline" label="Scan QR" onPress={() => router.push('/camera')} />
        <QuickAction icon="flame-outline" label="Trending" onPress={() => router.navigate('/discover' as Href)} />
        <QuickAction icon="eye-outline" label="Watchlist" onPress={() => router.navigate('/watch' as Href)} />
      </View>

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
        <View className="gap-0.5">
          <Text accessibilityRole="header" className="text-xl font-semibold text-foreground">
            Try one
          </Text>
          <Text className="text-sm text-muted">Real tokens, to see what a report looks like.</Text>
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
          {EXAMPLES.map((token, index) => (
            <FadeInItem index={index} key={token.mint}>
              <PressableScale
                accessibilityLabel={`Check ${token.name}`}
                accessibilityRole="button"
                className="w-36 gap-3 rounded-3xl bg-surface p-4"
                onPress={() => openReport(token.mint)}
              >
                <TokenLogo mint={token.mint} size={44} symbol={token.symbol} uri={logos.data?.get(token.mint)} />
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
