import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { FlatList, Image, type ImageSourcePropType, useWindowDimensions, View } from 'react-native'
import { createMMKV } from 'react-native-mmkv'

import { logEvent } from '@/features/settings/data-access/app-store'
import { ActionButton, CloseButton } from '@/features/shell/ui/action-button'
import { Popup } from '@/features/shell/ui/sheet'
import { Text } from '@/features/shell/ui/text'

// The "how to use Mintseer" tour: a popup with eight slides, each a short screen recording of the real app. It opens
// by itself once, on the first start after install, and any time after that from Settings or the ? button on the
// Scan home.

type Slide = { key: string; title: string; body: string; gif: ImageSourcePropType }

const SLIDES: Slide[] = [
  {
    body: 'Paste a token address or scan its QR code, then tap Check token. Mintseer runs 19 safety checks in a few seconds.',
    gif: require('./gifs/check.gif'),
    key: 'check',
    title: 'Check any token',
  },
  {
    body: 'One word tells you what to do: Looks OK, Be careful, Risky or Avoid. Every check under it explains itself in one sentence.',
    gif: require('./gifs/report.gif'),
    key: 'report',
    title: 'Read the answer',
  },
  {
    body: 'Tap Watch on a report. Then set your own price, market cap and update alerts, and add widgets with logos and charts to your home screen.',
    gif: require('./gifs/watch.gif'),
    key: 'watch',
    title: 'Watch it and get alerts',
  },
  {
    body: 'In the Watch tab, follow any wallet or one of the busiest traders. You get an alert when they trade, and Copy opens the same token for you. You choose the amount and your wallet approves it.',
    gif: require('./gifs/copy.gif'),
    key: 'copy',
    title: 'Follow and copy traders',
  },
  {
    body: 'Tap X-ray and pick your wallet or paste any address. See its value, profit, risky holdings and recent trades before you follow it.',
    gif: require('./gifs/xray.gif'),
    key: 'xray',
    title: 'X-ray any wallet',
  },
  {
    body: 'Make a wallet right here, or connect Phantom, Solflare or the Seeker wallet. Then add money with a card or Google Pay, and buy, sell and send.',
    gif: require('./gifs/wallet.gif'),
    key: 'wallet',
    title: 'Your wallet',
  },
  {
    body: 'Pay a shop by scanning its QR code or tapping its sticker, with any token you hold. Or tap Get paid, type a price in your own money and show the code. The shop receives USDC.',
    gif: require('./gifs/pay.gif'),
    key: 'pay',
    title: 'Pay and get paid',
  },
  {
    body: 'Open Jupiter or Raydium in the Browser tab, pick Mintseer in the site\'s wallet list, and approve in your wallet. Fake sites get a red warning.',
    gif: require('./gifs/browser.gif'),
    key: 'browser',
    title: 'Use dApps safely',
  },
]

const storage = createMMKV({ id: 'mintseer-ui' })
// Set once the tour has opened by itself (or was closed in an older version), so it never opens by itself again.
const SEEN = 'tour:hidden'
let open = false
let autoShown = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function openTour() {
  open = true
  emit()
}

function closeTour(how: string) {
  storage.set(SEEN, true)
  open = false
  logEvent('app', 'Closed the how-to tour', how)
  emit()
}

export function TourPopup() {
  const { width: screen, height: screenHeight } = useWindowDimensions()
  const visible = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => open,
  )
  const list = useRef<FlatList<Slide>>(null)
  const [index, setIndex] = useState(0)
  const width = Math.min(screen - 40, 420)
  const gifHeight = Math.min(340, Math.round(screenHeight * 0.38))
  const last = index === SLIDES.length - 1

  // Opens by itself only on the very first start. It is marked as seen right away, so closing the app mid-tour does
  // not bring it back on the next start either.
  useEffect(() => {
    if (autoShown) return
    autoShown = true
    if (storage.getBoolean(SEEN) === undefined) {
      const timer = setTimeout(() => {
        storage.set(SEEN, true)
        openTour()
      }, 900)
      return () => clearTimeout(timer)
    }
  }, [])

  const goTo = (next: number) => {
    list.current?.scrollToOffset({ animated: true, offset: next * width })
    setIndex(next)
  }
  const finish = (how: string) => {
    closeTour(how)
    setIndex(0)
  }

  return (
    <Popup onClose={() => finish('closed')} open={visible}>
      <View style={{ width }}>
        <FlatList
          data={SLIDES}
          getItemLayout={(_, i) => ({ index: i, length: width, offset: width * i })}
          horizontal
          keyExtractor={(s) => s.key}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          pagingEnabled
          ref={list}
          renderItem={({ item, index: i }) => (
            <View style={{ width }}>
              <View className="items-center bg-background" style={{ height: gifHeight }}>
                <Image
                  accessibilityIgnoresInvertColors
                  accessibilityLabel={`Screen recording: ${item.title}`}
                  resizeMode="contain"
                  source={item.gif}
                  style={{ height: gifHeight, width }}
                />
              </View>
              <View className="gap-1.5 px-5 pt-4">
                <Text className="text-xs font-semibold text-brand">
                  Step {i + 1} of {SLIDES.length}
                </Text>
                <Text accessibilityRole="header" className="text-xl font-bold tracking-tight text-foreground">
                  {item.title}
                </Text>
                <Text className="text-sm leading-5 text-muted" style={{ minHeight: 80 }}>
                  {item.body}
                </Text>
              </View>
            </View>
          )}
          showsHorizontalScrollIndicator={false}
        />
        <View className="absolute right-3 top-3">
          <CloseButton label="Close the tour" onPress={() => finish('closed')} />
        </View>

        <View className="gap-3 px-5 pb-5 pt-2">
          <View accessibilityElementsHidden className="flex-row justify-center gap-1.5" importantForAccessibility="no-hide-descendants">
            {SLIDES.map((s, i) => (
              <View className={`h-1.5 rounded-full ${i === index ? 'w-5 bg-foreground' : 'w-1.5 bg-surface-tertiary'}`} key={s.key} />
            ))}
          </View>
          <Text className="text-center text-xs text-muted">Open this tour again any time from the ? button or Settings.</Text>
          <View className="flex-row gap-3">
            {last ? (
              <ActionButton className="flex-1" icon="arrow-back" label="Back" onPress={() => goTo(index - 1)} size="md" tone="soft" />
            ) : (
              <ActionButton className="flex-1" label="Skip" onPress={() => finish('skipped')} size="md" tone="soft" />
            )}
            {last ? (
              <ActionButton className="flex-1" icon="shield-checkmark" label="Start checking" onPress={() => finish('finished')} size="md" tone="brand" />
            ) : (
              <ActionButton className="flex-1" iconRight="arrow-forward" label="Next" onPress={() => goTo(index + 1)} size="md" />
            )}
          </View>
        </View>
      </View>
    </Popup>
  )
}
