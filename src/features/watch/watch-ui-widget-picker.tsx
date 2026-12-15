import Ionicons from '@expo/vector-icons/Ionicons'
import { type Href, useRouter } from 'expo-router'
import type { ComponentProps } from 'react'
import { Pressable, View } from 'react-native'
import { requestPinWidget } from 'react-native-android-widget'

import { logEvent } from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ActionButton, CloseButton } from '@/features/shell/ui/action-button'
import { Popup, Sheet } from '@/features/shell/ui/sheet'
import { Text } from '@/features/shell/ui/text'

import { WIDGETS } from './widget/widget-task-handler'

type IconName = ComponentProps<typeof Ionicons>['name']

const ICONS: Record<string, IconName> = {
  CopyFeed: 'people-outline',
  TokenChart: 'analytics-outline',
  Movers: 'swap-vertical',
  Portfolio: 'wallet-outline',
  RiskBoard: 'shield-half-outline',
  Ticker: 'ellipsis-horizontal',
  TokenGrid: 'grid-outline',
  TokenSquare: 'square-outline',
  TokenStrip: 'remove-outline',
  Watchlist: 'list-outline',
}

// The home-screen widget designs. Tapping one asks Android to place it.
export function WatchUiWidgetPicker({
  onClose,
  onResult,
  open,
}: {
  open: boolean
  onClose: () => void
  onResult: (message: string) => void
}) {
  const { foregroundColor, mutedColor } = useTheme()
  const add = async (name: string, title: string) => {
    onClose()
    const pinned = await requestPinWidget({ widgetName: name }).catch(() => false)
    logEvent('watch', `Asked to add the ${title} widget`)
    onResult(
      pinned
        ? 'Confirm on the next screen to place the widget.'
        : 'Long-press your home screen, tap Widgets, then find Mintseer.',
    )
  }
  return (
    <Sheet onClose={onClose} open={open} subtitle="Pick a design. You can add several." title="Add a widget">
      <View className="overflow-hidden rounded-3xl bg-background">
        {WIDGETS.map((w, index) => (
          <Pressable
            accessibilityHint={w.about}
            accessibilityLabel={`${w.title}, ${w.size}`}
            accessibilityRole="button"
            android_ripple={{ color: '#80808026' }}
            className={`min-h-16 flex-row items-center gap-3 px-4 py-3 ${index ? 'border-t border-border' : ''}`}
            key={w.name}
            onPress={() => void add(w.name, w.title)}
          >
            <View className="h-11 w-11 items-center justify-center rounded-2xl bg-surface-secondary">
              <Ionicons color={foregroundColor} name={ICONS[w.name] ?? 'apps-outline'} size={22} />
            </View>
            <View className="flex-1 gap-0.5">
              <Text className="text-base font-semibold text-foreground">
                {w.title} <Text className="text-xs font-normal text-muted">{w.size}</Text>
              </Text>
              <Text className="text-sm leading-5 text-muted">{w.about}</Text>
            </View>
            <Ionicons color={mutedColor} name="add-circle-outline" size={22} />
          </Pressable>
        ))}
      </View>
    </Sheet>
  )
}

// Shown instead of the picker while nothing is watched: a widget would be empty.
export function WatchUiEmptyPopup({ onClose, open }: { open: boolean; onClose: () => void }) {
  const router = useRouter()
  const { tintColor } = useTheme()
  const go = (href: Href) => {
    onClose()
    router.navigate(href)
  }
  return (
    <Popup onClose={onClose} open={open}>
      <View className="gap-4 p-5">
        <View className="flex-row items-start justify-between">
          <View className="h-14 w-14 items-center justify-center rounded-full bg-brand/15">
            <Ionicons color={tintColor} name="eye-outline" size={28} />
          </View>
          <CloseButton onPress={onClose} />
        </View>
        <View className="gap-1.5">
          <Text accessibilityRole="header" className="text-xl font-semibold text-foreground">
            Watch a token first
          </Text>
          <Text className="text-base leading-6 text-muted">
            Most widgets show the tokens on your watchlist, and it is empty. Check a token, tap Watch on its report,
            then come back to add a widget. The Portfolio widget needs no watchlist: add it from the Wallet tab.
          </Text>
        </View>
        <View className="gap-3">
          <ActionButton icon="shield-checkmark" label="Check a token" onPress={() => go('/')} />
          <ActionButton icon="compass-outline" label="Find one in Explore" onPress={() => go('/discover' as Href)} tone="soft" />
        </View>
      </View>
    </Popup>
  )
}
