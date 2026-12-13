import Ionicons from '@expo/vector-icons/Ionicons'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { FlatList, Image, type ImageSourcePropType, Pressable, useWindowDimensions, View } from 'react-native'
import { createMMKV } from 'react-native-mmkv'

import { logEvent } from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ActionButton, CloseButton } from '@/features/shell/ui/action-button'
import { Popup } from '@/features/shell/ui/sheet'
import { Text } from '@/features/shell/ui/text'

// The "how to use Mintseer" tour: a popup with seven slides, each a short screen recording of the real app. It opens
// on launch until the user ticks "Do not show again", and any time from Settings or the ? button on the Scan home.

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
    body: 'Connect Phantom, Solflare or the Seeker wallet to buy, sell and send. No wallet yet? Mintseer shows you how to get one. Your keys stay in your wallet.',
    gif: require('./gifs/wallet.gif'),
    key: 'wallet',
    title: 'Connect your wallet',
  },
  {
    body: 'Open Jupiter or Raydium in the Browser tab, pick Mintseer in the site\'s wallet list, and approve in your wallet. Fake sites get a red warning.',
    gif: require('./gifs/browser.gif'),
    key: 'browser',
    title: 'Use dApps safely',
  },
]

const storage = createMMKV({ id: 'mintseer-ui' })
const HIDDEN = 'tour:hidden'
let open = false
let autoShown = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function openTour() {
  open = true
  emit()
}

function closeTour(hideNextTime: boolean, how: string) {
  storage.set(HIDDEN, hideNextTime)
  open = false
  logEvent('app', 'Closed the how-to tour', hideNextTime ? `${how}, do not show again` : how)
  emit()
}

function Checkbox({ checked, label, onChange }: { checked: boolean; label: string; onChange: (v: boolean) => void }) {
  const { onAccentColor } = useTheme()
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      className="min-h-11 flex-row items-center gap-3"
      hitSlop={6}
      onPress={() => onChange(!checked)}
    >
      <View className={`h-6 w-6 items-center justify-center rounded-md border-2 ${checked ? 'border-accent bg-accent' : 'border-muted'}`}>
        {checked ? <Ionicons color={onAccentColor} name="checkmark" size={16} /> : null}
      </View>
      <Text className="text-sm text-foreground">{label}</Text>
    </Pressable>
  )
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
  const [hide, setHide] = useState(() => storage.getBoolean(HIDDEN) ?? false)
  const width = Math.min(screen - 40, 420)
  const gifHeight = Math.min(340, Math.round(screenHeight * 0.38))
  const last = index === SLIDES.length - 1

  // Opens by itself once per app start, unless the user asked not to see it again.
  useEffect(() => {
    if (autoShown) return
    autoShown = true
    if (!(storage.getBoolean(HIDDEN) ?? false)) {
      const timer = setTimeout(openTour, 900)
      return () => clearTimeout(timer)
    }
  }, [])

  const goTo = (next: number) => {
    list.current?.scrollToOffset({ animated: true, offset: next * width })
    setIndex(next)
  }
  const finish = (how: string) => {
    closeTour(hide, how)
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
          <Checkbox checked={hide} label="Do not show again" onChange={setHide} />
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
