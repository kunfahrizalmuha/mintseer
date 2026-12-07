import { Pressable, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'

import type { RiskCheck } from '@/features/scan/util/risk-rules'

import { STATUS } from './scan-ui-tokens'

// The signature detail from DESIGN.md: one segment per check, heaviest checks first, filled with its status.
// Segments settle in left to right; with reduced motion on, Reanimated skips the entering animation.
export function ScanUiAssayStrip({ checks, onPress }: { checks: RiskCheck[]; onPress?: () => void }) {
  const ordered = [...checks].sort((a, b) => b.weight - a.weight)
  const counts = { fail: 0, pass: 0, unknown: 0, warn: 0 }
  for (const check of checks) counts[check.status] += 1
  const summary = `${counts.pass} passed, ${counts.warn} caution, ${counts.fail} failed, ${counts.unknown} without data. Shows the checks list.`

  return (
    <Pressable
      accessibilityHint={summary}
      accessibilityLabel="Check summary"
      accessibilityRole="button"
      onPress={onPress}
    >
      <View className="h-3 flex-row gap-[3px]">
        {ordered.map((check, index) => (
          <Animated.View
            className={`flex-1 rounded-[3px] ${STATUS[check.status].segmentClass}`}
            entering={FadeIn.delay(index * 30).duration(220)}
            key={check.key}
          />
        ))}
      </View>
    </Pressable>
  )
}
