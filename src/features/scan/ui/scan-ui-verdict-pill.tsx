import { View } from 'react-native'

import type { RiskLevel } from '@/features/scan/util/risk-score'
import { VERDICT_WORD } from '@/features/scan/util/verdict'
import { Text } from '@/features/shell/ui/text'

const TONE: Record<RiskLevel, { box: string; text: string }> = {
  Critical: { box: 'bg-fail/15', text: 'text-fail' },
  High: { box: 'bg-fail/15', text: 'text-fail' },
  Low: { box: 'bg-pass/15', text: 'text-pass' },
  Moderate: { box: 'bg-caution/15', text: 'text-caution' },
}

// The verdict in two words on a tinted pill: Looks OK, Be careful, Risky, Avoid.
export function ScanUiVerdictPill({ level, score }: { level: RiskLevel; score?: number }) {
  const tone = TONE[level]
  return (
    <View className={`flex-row items-center gap-1 rounded-full px-2.5 py-1 ${tone.box}`}>
      <Text className={`text-xs font-semibold ${tone.text}`}>{VERDICT_WORD[level]}</Text>
      {score !== undefined ? (
        <Text className={`text-xs ${tone.text}`} style={{ fontVariant: ['tabular-nums'] }}>
          {score}
        </Text>
      ) : null}
    </View>
  )
}
