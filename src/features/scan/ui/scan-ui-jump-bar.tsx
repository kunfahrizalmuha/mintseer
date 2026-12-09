import Ionicons from '@expo/vector-icons/Ionicons'
import type { ComponentProps } from 'react'
import { ScrollView, View } from 'react-native'

import { useTheme } from '@/features/shell/data-access/use-theme'
import { PressableScale } from '@/features/shell/ui/motion'
import { Text } from '@/features/shell/ui/text'

type IconName = ComponentProps<typeof Ionicons>['name']

// One round button per part of the report. Tapping one scrolls to that part (and opens it if it was hidden).
const JUMPS: { key: string; label: string; icon: IconName }[] = [
  { icon: 'trending-up', key: 'chart', label: 'Chart' },
  { icon: 'bar-chart-outline', key: 'market', label: 'Market' },
  { icon: 'swap-vertical', key: 'trades', label: 'Trades' },
  { icon: 'shield-checkmark-outline', key: 'checks', label: 'Checks' },
  { icon: 'people-outline', key: 'holders', label: 'Holders' },
  { icon: 'water-outline', key: 'pools', label: 'Pools' },
  { icon: 'link-outline', key: 'links', label: 'Links' },
]

export function ScanUiJumpBar({ onJump }: { onJump: (key: string) => void }) {
  const { foregroundColor } = useTheme()
  return (
    <ScrollView
      accessibilityLabel="Jump to a part of this report"
      contentContainerStyle={{ gap: 14, paddingHorizontal: 16 }}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -16 }}
    >
      {JUMPS.map((j) => (
        <PressableScale
          accessibilityLabel={`Go to ${j.label}`}
          accessibilityRole="button"
          className="items-center gap-2"
          key={j.key}
          onPress={() => onJump(j.key)}
        >
          <View className="h-14 w-14 items-center justify-center rounded-full bg-surface">
            <Ionicons color={foregroundColor} name={j.icon} size={24} />
          </View>
          <Text className="text-xs font-medium text-foreground">{j.label}</Text>
        </PressableScale>
      ))}
    </ScrollView>
  )
}
