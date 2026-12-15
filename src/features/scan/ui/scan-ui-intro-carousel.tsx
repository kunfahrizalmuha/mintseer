import Ionicons from '@expo/vector-icons/Ionicons'
import { type Href, useRouter } from 'expo-router'
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from 'react'
import { type FlatList, useWindowDimensions, View } from 'react-native'
import Animated, {
  Extrapolation,
  interpolate,
  interpolateColor,
  type SharedValue,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated'

import { useTheme } from '@/features/shell/data-access/use-theme'
import { AssayRing } from '@/features/shell/ui/assay-ring'
import { BrandMark } from '@/features/shell/ui/brand-mark'
import { PressableScale } from '@/features/shell/ui/motion'
import { Text } from '@/features/shell/ui/text'
import { TokenLogo } from '@/features/shell/ui/token-logo'
import { openXrayChooser } from '@/features/xray/xray-chooser'

// The intro banners at the top of the Scan home: one card per thing Mintseer does, each opening that feature.
// They slide by themselves every few seconds (not with reduced motion) and stop while the user swipes.

type IconName = ComponentProps<typeof Ionicons>['name']

const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const SKR = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
const SKR_COPY = '2Q1vCwW9hN2bcC8a8d4qhZgMyegMgZHPm2E6ivQpeyo2'
// Equal to the screen padding, so the next card stays fully off screen until it slides in.
const GAP = 20
const CARD_HEIGHT = 172
const AUTO_MS = 5000
const RESUME_MS = 7000

type Slide = {
  key: string
  eyebrow: string
  title: string
  body: string
  cta: string
  href: Href
  art: () => ReactNode
}

function Well({ children }: { children: ReactNode }) {
  return <View className="h-24 w-24 items-center justify-center rounded-full bg-background">{children}</View>
}

function Badge({ icon, tone = 'brand' }: { icon: IconName; tone?: 'brand' | 'fail' }) {
  return (
    <View
      className={`absolute -bottom-1 -right-1 h-9 w-9 items-center justify-center rounded-full border-[3px] border-surface ${tone === 'fail' ? 'bg-fail' : 'bg-brand'}`}
    >
      <Ionicons color="#FFFFFF" name={icon} size={16} />
    </View>
  )
}

function IconArt({ badge, icon }: { icon: IconName; badge: IconName }) {
  const { foregroundColor } = useTheme()
  return (
    <View>
      <Well>
        <Ionicons color={foregroundColor} name={icon} size={40} />
      </Well>
      <Badge icon={badge} />
    </View>
  )
}

const SLIDES: Slide[] = [
  {
    art: () => (
      <AssayRing ring="pppppppppppwppwpfpu" size={96}>
        <TokenLogo mint={JUP} seal={false} size={70} symbol="JUP" />
      </AssayRing>
    ),
    body: 'Paste any Solana token. Mintseer explains every risk in plain words.',
    cta: 'Try it on JUP',
    eyebrow: 'Safety check',
    href: { params: { mint: JUP }, pathname: '/token/[mint]' },
    key: 'checks',
    title: '19 checks, one plain answer',
  },
  {
    art: () => (
      <View className="h-24 w-28 justify-center">
        <View className="absolute left-0 top-2">
          <TokenLogo mint={SKR} seal={false} size={60} symbol="SKR" />
        </View>
        <View className="absolute bottom-1 right-0 rounded-full border-[3px] border-surface">
          <TokenLogo mint={SKR_COPY} seal={false} size={56} symbol="SKR" />
          <Badge icon="close" tone="fail" />
        </View>
      </View>
    ),
    body: 'Scammers copy famous names and logos. See which token is the real one.',
    cta: 'See a copycat',
    eyebrow: 'Copycat alert',
    href: { params: { mint: SKR_COPY }, pathname: '/token/[mint]' },
    key: 'copycat',
    title: 'Spot fake copies',
  },
  {
    art: () => (
      <View>
        <Well>
          <BrandMark height={34} />
        </Well>
        <Badge icon="globe-outline" />
      </View>
    ),
    body: 'Jupiter, Raydium and more connect through your own wallet app. Pick Mintseer in the list.',
    cta: 'Open browser',
    eyebrow: 'dApp browser',
    href: '/browser' as Href,
    key: 'browser',
    title: 'Use dApps without leaving',
  },
  {
    art: () => <IconArt badge="flash" icon="card-outline" />,
    body: 'Pay a shop in its own currency with whatever token you hold. The shop receives USDC.',
    cta: 'Open Pay',
    eyebrow: 'Tap to pay',
    href: '/wallet/pay' as Href,
    key: 'pay',
    title: 'Pay with any token',
  },
  {
    art: () => <IconArt badge="trending-up" icon="notifications-outline" />,
    body: 'Get told when a price jumps, pool money drains or minting is switched back on.',
    cta: 'Open watchlist',
    eyebrow: 'Watchlist',
    href: '/watch' as Href,
    key: 'watch',
    title: 'Alerts while you sleep',
  },
  {
    art: () => <IconArt badge="scan" icon="wallet-outline" />,
    body: 'See what any wallet holds and how risky its tokens are, before you follow it.',
    cta: 'Pick a wallet',
    eyebrow: 'Wallet X-ray',
    href: '/wallet' as Href,
    key: 'xray',
    title: 'X-ray any wallet',
  },
  {
    art: () => <IconArt badge="flame" icon="compass-outline" />,
    body: 'Trending pools, new launches and live prices, with data from CoinGecko.',
    cta: 'Explore tokens',
    eyebrow: 'Explore',
    href: '/discover' as Href,
    key: 'explore',
    title: 'See what is moving',
  },
  {
    art: () => <IconArt badge="shield-checkmark" icon="phone-portrait-outline" />,
    body: 'Signs with Seed Vault, Phantom or Solflare through Mobile Wallet Adapter. Keys never leave your wallet.',
    cta: 'Connect wallet',
    eyebrow: 'Solana Seeker',
    href: '/wallet' as Href,
    key: 'seeker',
    title: 'Made for Seeker',
  },
]

function Dot({ index, scrollX, step }: { index: number; scrollX: SharedValue<number>; step: number }) {
  const { foregroundColor, mutedColor } = useTheme()
  const style = useAnimatedStyle(() => {
    const range = [(index - 1) * step, index * step, (index + 1) * step]
    return {
      backgroundColor: interpolateColor(scrollX.get(), range, [`${mutedColor}66`, foregroundColor, `${mutedColor}66`]),
      width: interpolate(scrollX.get(), range, [6, 20, 6], Extrapolation.CLAMP),
    }
  })
  return <Animated.View style={[{ borderRadius: 3, height: 6 }, style]} />
}

function SlideCard({ onPress, slide, width }: { slide: Slide; width: number; onPress: () => void }) {
  const { foregroundColor } = useTheme()
  return (
    <PressableScale
      accessibilityHint={slide.body}
      accessibilityLabel={`${slide.title}. ${slide.cta}`}
      accessibilityRole="button"
      className="flex-row items-center gap-4 overflow-hidden rounded-3xl bg-surface py-4 pl-5 pr-4"
      onPress={onPress}
      // At least this tall, and taller when a small screen or large text needs more lines: every card then grows to
      // the tallest one, so no sentence is ever cut off.
      style={{ flexGrow: 1, minHeight: CARD_HEIGHT, width }}
    >
      <View className="flex-1 gap-1.5">
        <Text className="text-xs font-semibold text-brand">{slide.eyebrow}</Text>
        <Text className="text-[19px] font-bold leading-6 tracking-tight text-foreground">{slide.title}</Text>
        <Text className="text-sm leading-5 text-muted">{slide.body}</Text>
        <View className="mt-1 flex-row items-center gap-1">
          <Text className="text-sm font-semibold text-foreground">{slide.cta}</Text>
          <Ionicons color={foregroundColor} name="arrow-forward" size={15} />
        </View>
      </View>
      <View className="items-center justify-center">{slide.art()}</View>
    </PressableScale>
  )
}

export function ScanUiIntroCarousel() {
  const router = useRouter()
  const { width: screen } = useWindowDimensions()
  const reduceMotion = useReducedMotion()
  const cardWidth = screen - 40
  const step = cardWidth + GAP
  const list = useRef<FlatList<Slide>>(null)
  const scrollX = useSharedValue(0)
  const [active, setActive] = useState(0)
  const [pausedUntil, setPausedUntil] = useState(0)

  const onScroll = useAnimatedScrollHandler((e) => {
    scrollX.set(e.contentOffset.x)
  })

  // Advances one card every few seconds and wraps around; a swipe pauses it for a while.
  useEffect(() => {
    if (reduceMotion) return
    const wait = Math.max(AUTO_MS, pausedUntil - Date.now())
    const timer = setTimeout(() => {
      const next = (active + 1) % SLIDES.length
      list.current?.scrollToOffset({ animated: true, offset: next * step })
      setActive(next)
    }, wait)
    return () => clearTimeout(timer)
  }, [active, pausedUntil, reduceMotion, step])

  return (
    <View className="gap-3">
      <Animated.FlatList
        accessibilityLabel="What Mintseer does"
        contentContainerStyle={{ paddingHorizontal: 20 }}
        data={SLIDES}
        decelerationRate="fast"
        getItemLayout={(_, index) => ({ index, length: step, offset: step * index })}
        horizontal
        keyExtractor={(s) => s.key}
        onMomentumScrollEnd={(e) => setActive(Math.round(e.nativeEvent.contentOffset.x / step))}
        onScroll={onScroll}
        onScrollBeginDrag={() => setPausedUntil(Date.now() + RESUME_MS)}
        ref={list}
        renderItem={({ index, item }) => (
          <View style={{ marginRight: index === SLIDES.length - 1 ? 0 : GAP }}>
            <SlideCard
              // Tabs are switched to; token reports open on top of the Scan home.
              onPress={() =>
                item.key === 'xray'
                  ? openXrayChooser()
                  : typeof item.href === 'string'
                    ? router.navigate(item.href)
                    : router.push(item.href)
              }
              slide={item}
              width={cardWidth}
            />
          </View>
        )}
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        style={{ marginHorizontal: -20 }}
      />
      <View
        accessibilityElementsHidden
        className="flex-row items-center justify-center gap-1.5"
        importantForAccessibility="no-hide-descendants"
      >
        {SLIDES.map((s, index) => (
          <Dot index={index} key={s.key} scrollX={scrollX} step={step} />
        ))}
      </View>
    </View>
  )
}
