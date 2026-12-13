import Ionicons from '@expo/vector-icons/Ionicons'
import { useEffect, useState } from 'react'
import { ActivityIndicator, View } from 'react-native'

import { useTheme } from '@/features/shell/data-access/use-theme'
import { Text } from '@/features/shell/ui/text'

export type LoadingStep = {
  label: string
  state: 'waiting' | 'working' | 'done'
  // Shown at the end of the line, such as "6 of 15".
  detail?: string
  // How far a working step is, 0 to 1, when it can be counted.
  fraction?: number
}

const TABULAR = { fontVariant: ['tabular-nums' as const] }

// A loading card that proves work is happening: a spinner, the seconds so far, a bar that fills, and each step
// ticking off as it finishes. Used wherever a read can take more than a moment.
export function LoadingSteps({ note, steps, title }: { title: string; steps: LoadingStep[]; note?: string }) {
  const { isDark, mutedColor, tintColor } = useTheme()
  const passColor = isDark ? '#34D399' : '#047857'
  const [startedAt] = useState(() => Date.now())
  const [now, setNow] = useState(startedAt)
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000))
  const progress = steps.reduce((sum, s) => sum + (s.state === 'done' ? 1 : s.state === 'working' ? (s.fraction ?? 0) : 0), 0)
  const percent = Math.round((progress / Math.max(1, steps.length)) * 100)

  return (
    <View
      accessibilityLabel={`${title}. ${percent} percent done.`}
      accessibilityRole="progressbar"
      accessibilityValue={{ max: 100, min: 0, now: percent }}
      accessible
      className="gap-3 rounded-3xl bg-surface p-4"
    >
      <View className="flex-row items-center gap-3">
        <ActivityIndicator color={tintColor} />
        <Text className="flex-1 text-base font-semibold text-foreground">{title}</Text>
        <Text className="text-sm text-muted" style={TABULAR}>
          {seconds}s
        </Text>
      </View>
      <View className="h-1.5 overflow-hidden rounded-full bg-background">
        <View className="h-full rounded-full bg-brand" style={{ width: `${Math.max(4, percent)}%` }} />
      </View>
      <View className="gap-2">
        {steps.map((step) => (
          <View className="min-h-6 flex-row items-center gap-3" key={step.label}>
            <View className="h-5 w-5 items-center justify-center">
              {step.state === 'working' ? (
                <ActivityIndicator color={tintColor} size="small" />
              ) : (
                <Ionicons
                  color={step.state === 'done' ? passColor : mutedColor}
                  name={step.state === 'done' ? 'checkmark-circle' : 'ellipse-outline'}
                  size={18}
                />
              )}
            </View>
            <Text
              className={`flex-1 text-sm ${step.state === 'waiting' ? 'text-muted' : 'text-foreground'}`}
              numberOfLines={1}
            >
              {step.label}
            </Text>
            {step.detail ? (
              <Text className="text-sm text-muted" style={TABULAR}>
                {step.detail}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
      {seconds >= 8 ? (
        <Text className="text-sm leading-5 text-muted">{note ?? 'Still working. Busy wallets take a little longer.'}</Text>
      ) : null}
    </View>
  )
}
