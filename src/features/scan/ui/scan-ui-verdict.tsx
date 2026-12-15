import Ionicons from '@expo/vector-icons/Ionicons'
import { View } from 'react-native'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { TokenLogo } from '@/features/shell/ui/token-logo'
import type { TokenReport } from '@/features/scan/util/verdict'

import { ScanUiAssayStrip } from './scan-ui-assay-strip'
import { ScanUiAddress } from './scan-ui-section'
import { LEVEL, NUMERIC, STATUS, statusColor } from './scan-ui-tokens'
import { Text } from '@/features/shell/ui/text'

export function ScanUiTokenHeader({ report }: { report: TokenReport }) {
  const f = report.facts
  return (
    <View className="flex-row items-center gap-3">
      <TokenLogo mint={f.mint} size={48} symbol={f.symbol} uri={f.imageUrl} />
      <View className="flex-1">
        <Text className="text-[23px] font-semibold text-foreground" numberOfLines={1}>
          {f.name}
        </Text>
        <View className="flex-row flex-wrap items-center gap-x-3">
          <Text className="text-base font-medium text-muted">{f.symbol}</Text>
          <ScanUiAddress address={f.mint} label="Copy token address" />
        </View>
      </View>
    </View>
  )
}

export function ScanUiVerdict({ onStripPress, report }: { report: TokenReport; onStripPress?: () => void }) {
  const { isLight } = useTheme()
  const { score, verdict } = report
  const level = LEVEL[score.level]
  const meta = STATUS[level.status]
  const color = statusColor(level.status, isLight)

  return (
    <View className={`gap-4 rounded-3xl p-5 ${level.panelClass}`}>
      <View className="flex-row items-start gap-3">
        <Ionicons color={color} name={meta.icon} size={32} />
        <View className="flex-1 gap-1">
          <Text accessibilityRole="header" className={`text-[33px] font-bold leading-10 ${meta.textClass}`}>
            {verdict.word}
          </Text>
          <Text className="text-sm text-muted" style={NUMERIC}>
            {score.level} risk, score {score.score} of 100
          </Text>
        </View>
      </View>
      <Text className="text-base leading-6 font-medium text-foreground">{verdict.headline}</Text>
      <ScanUiAssayStrip checks={report.checks} onPress={onStripPress} />
      <Text className="text-xs text-muted" style={NUMERIC}>
        {score.passes} passed, {score.warns} caution, {score.fails} failed, {score.unknown} without data
      </Text>
      {verdict.watchOut.length ? (
        <View className="gap-2">
          {verdict.watchOut.map((line) => (
            <View className="flex-row gap-2.5" key={line}>
              <View accessibilityElementsHidden className="mt-2 h-1.5 w-1.5 rounded-full bg-foreground" importantForAccessibility="no" />
              <Text className="flex-1 text-sm leading-5 text-foreground">{line}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  )
}
