import Ionicons from '@expo/vector-icons/Ionicons'
import { useState } from 'react'
import { Alert, View } from 'react-native'

import { formatPrice } from '@/features/scan/util/format'
import { logEvent } from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { PressableScale } from '@/features/shell/ui/motion'
import { Text } from '@/features/shell/ui/text'

import { pinWatch, removeWatch, type WatchItem } from './data-access/watchlist-store'
import { WatchUiAlertEditor } from './watch-ui-alert-editor'
import { updateWatchlistWidget } from './widget/widget-task-handler'

type IconName = React.ComponentProps<typeof Ionicons>['name']

function Chip({
  active,
  danger,
  icon,
  label,
  onPress,
}: {
  icon: IconName
  label: string
  onPress: () => void
  active?: boolean
  danger?: boolean
}) {
  const { isLight, mutedColor, tintColor } = useTheme()
  const red = isLight ? '#B91C1C' : '#F87171'
  return (
    <PressableScale
      accessibilityRole="button"
      className={`min-h-11 flex-row items-center gap-1.5 rounded-full px-3.5 ${active ? 'bg-brand/15' : danger ? 'bg-fail/10' : 'bg-surface-secondary'}`}
      onPress={onPress}
    >
      <Ionicons color={active ? tintColor : danger ? red : mutedColor} name={icon} size={16} />
      <Text className={`text-xs font-semibold ${active ? 'text-brand' : danger ? 'text-fail' : 'text-foreground'}`}>
        {label}
      </Text>
    </PressableScale>
  )
}

// What is switched on for this token, as one short line.
function summary(item: WatchItem, now: number): string {
  const t = item.targets
  const parts = [
    t?.above ? `above ${formatPrice(t.above)}` : null,
    t?.below ? `below ${formatPrice(t.below)}` : null,
    t?.capAbove || t?.capBelow ? 'market cap target' : null,
    item.move ? `${item.move.pct}% ${item.move.direction === 'both' ? 'moves' : item.move.direction}` : null,
    item.updateEveryMin ? `update every ${item.updateEveryMin >= 60 ? `${item.updateEveryMin / 60} h` : `${item.updateEveryMin} min`}` : null,
  ].filter(Boolean)
  if (item.snoozedUntil && item.snoozedUntil > now) {
    return `Muted until ${new Date(item.snoozedUntil).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`
  }
  return parts.length ? `Alerts: ${parts.join(' · ')}` : 'Alerts: 10% moves, pool money and safety changes'
}

// Per-token controls under each watched token: its alerts, the square widget, and remove.
export function WatchUiControls({ item, pinned }: { item: WatchItem; pinned: boolean }) {
  const [editing, setEditing] = useState(false)
  const [now] = useState(() => Date.now())
  const custom = Boolean(
    item.targets?.above || item.targets?.below || item.targets?.capAbove || item.targets?.capBelow || item.move || item.updateEveryMin,
  )

  return (
    <View className="gap-2 px-4 pb-3">
      <View className="flex-row flex-wrap gap-2">
        <Chip active={custom} icon={custom ? 'notifications' : 'notifications-outline'} label="Edit alerts" onPress={() => setEditing(true)} />
        <Chip
          active={pinned}
          icon={pinned ? 'star' : 'star-outline'}
          label={pinned ? 'Main widget token' : 'Make main'}
          onPress={() => {
            pinWatch(item.mint)
            void updateWatchlistWidget()
            logEvent('watch', `${item.symbol} is now the main widget token`)
          }}
        />
        <Chip
          danger
          icon="trash-outline"
          label="Remove"
          onPress={() =>
            Alert.alert(`Stop watching ${item.symbol}?`, 'Its alerts and targets are removed too.', [
              { style: 'cancel', text: 'Keep' },
              {
                onPress: () => {
                  removeWatch(item.mint)
                  void updateWatchlistWidget()
                  logEvent('watch', `Stopped watching ${item.symbol}`)
                },
                style: 'destructive',
                text: 'Remove',
              },
            ])
          }
        />
      </View>
      <Text className="text-xs leading-4 text-muted" numberOfLines={2}>
        {summary(item, now)}
      </Text>
      {editing ? <WatchUiAlertEditor item={item} onClose={() => setEditing(false)} open /> : null}
    </View>
  )
}
