import Ionicons from '@expo/vector-icons/Ionicons'
import { useState } from 'react'
import { View } from 'react-native'
import { formatPrice } from '@/features/scan/util/format'
import { logEvent } from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { IconButton } from '@/features/shell/ui/icon-button'
import { FadeInItem, PressableScale } from '@/features/shell/ui/motion'

import { pinWatch, removeWatch, updateWatch, type WatchItem } from './data-access/watchlist-store'
import { updateWatchlistWidget } from './widget/widget-task-handler'
import { Text, TextInput } from '@/features/shell/ui/text'

function Chip({
  active,
  icon,
  label,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name']
  label: string
  onPress: () => void
  active?: boolean
}) {
  const { mutedColor, tintColor } = useTheme()
  return (
    <PressableScale
      accessibilityRole="button"
      className={`min-h-10 flex-row items-center gap-1.5 rounded-full border px-3 ${active ? 'border-brand' : 'border-border'}`}
      onPress={onPress}
    >
      <Ionicons color={active ? tintColor : mutedColor} name={icon} size={16} />
      <Text className="text-xs font-medium text-foreground">{label}</Text>
    </PressableScale>
  )
}

// Per-token controls under each watched token: price targets, pin to the square widget, remove.
export function WatchUiControls({ item, pinned }: { item: WatchItem; pinned: boolean }) {
  const { mutedColor } = useTheme()
  const [open, setOpen] = useState(false)
  const [above, setAbove] = useState(item.targets?.above ? String(item.targets.above) : '')
  const [below, setBelow] = useState(item.targets?.below ? String(item.targets.below) : '')
  const hasTarget = Boolean(item.targets?.above || item.targets?.below)
  const [openedAt] = useState(() => Date.now())
  const snoozed = item.snoozedUntil && item.snoozedUntil > openedAt

  const save = () => {
    const parse = (v: string) => {
      const n = Number(v.replace(',', '.'))
      return Number.isFinite(n) && n > 0 ? n : null
    }
    const targets = { above: parse(above), below: parse(below) }
    updateWatch(item.mint, { targets })
    logEvent(
      'watch',
      `Price alert set for ${item.symbol}`,
      [
        targets.above ? `above ${formatPrice(targets.above)}` : null,
        targets.below ? `below ${formatPrice(targets.below)}` : null,
      ]
        .filter(Boolean)
        .join(', ') || 'cleared',
    )
    setOpen(false)
  }

  return (
    <View className="gap-3 px-4 pb-3">
      <View className="flex-row flex-wrap gap-2">
        <Chip
          active={hasTarget || open}
          icon="alarm-outline"
          label={hasTarget ? 'Price alert on' : 'Price alert'}
          onPress={() => setOpen((v) => !v)}
        />
        <Chip
          active={pinned}
          icon="apps-outline"
          label={pinned ? 'On square widget' : 'Show on widget'}
          onPress={() => {
            pinWatch(item.mint)
            void updateWatchlistWidget()
            logEvent('watch', `${item.symbol} pinned to the square widget`)
          }}
        />
        <Chip
          icon="trash-outline"
          label="Remove"
          onPress={() => {
            removeWatch(item.mint)
            void updateWatchlistWidget()
            logEvent('watch', `Stopped watching ${item.symbol}`)
          }}
        />
      </View>
      {snoozed ? (
        <Text className="text-xs text-caution">
          Alerts snoozed until{' '}
          {new Date(item.snoozedUntil!).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}.
        </Text>
      ) : null}
      {open ? (
        <FadeInItem className="gap-2 rounded-3xl bg-surface p-3">
          <Text className="text-xs text-muted">
            Prices in US dollars. Now {formatPrice(item.last.priceUsd)}. Each alert fires once.
          </Text>
          <View className="flex-row gap-2">
            <TextInput
              accessibilityLabel={`Alert when ${item.symbol} rises above`}
              className="min-h-11 flex-1 rounded-md border border-border px-3 text-sm text-foreground"
              keyboardType="decimal-pad"
              onChangeText={setAbove}
              placeholder="Above $"
              placeholderTextColor={mutedColor}
              value={above}
            />
            <TextInput
              accessibilityLabel={`Alert when ${item.symbol} falls below`}
              className="min-h-11 flex-1 rounded-md border border-border px-3 text-sm text-foreground"
              keyboardType="decimal-pad"
              onChangeText={setBelow}
              placeholder="Below $"
              placeholderTextColor={mutedColor}
              value={below}
            />
          </View>
          <IconButton icon="checkmark-circle-outline" label="Save price alert" onPress={save} size="md" />
        </FadeInItem>
      ) : null}
    </View>
  )
}
