import Ionicons from '@expo/vector-icons/Ionicons'
import { View } from 'react-native'

import { openLink } from '@/features/scan/ui/scan-ui-section'
import { MONO, NUMERIC } from '@/features/scan/ui/scan-ui-tokens'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { Text } from '@/features/shell/ui/text'

export type Tone = 'ok' | 'error' | 'info' | 'caution'

// A status line: color, icon and a word together, never color alone (design contract).
export function PayNote({ signature, text, tone }: { text: string; tone: Tone; signature?: string }) {
  const { isLight, mutedColor } = useTheme()
  const color =
    tone === 'ok'
      ? isLight
        ? '#047857'
        : '#34D399'
      : tone === 'error'
        ? isLight
          ? '#B91C1C'
          : '#F87171'
        : tone === 'caution'
          ? isLight
            ? '#B45309'
            : '#FBBF24'
          : mutedColor
  const icon =
    tone === 'ok'
      ? 'checkmark-circle'
      : tone === 'error'
        ? 'close-circle'
        : tone === 'caution'
          ? 'alert-circle'
          : 'information-circle'
  return (
    <View
      accessibilityLiveRegion="polite"
      className={`flex-row gap-3 rounded-3xl p-4 ${tone === 'error' ? 'bg-fail/10' : tone === 'ok' ? 'bg-pass/10' : tone === 'caution' ? 'bg-caution/10' : 'bg-surface'}`}
    >
      <Ionicons color={color} name={icon} size={20} style={{ marginTop: 1 }} />
      <View className="flex-1 gap-2">
        <Text className="text-sm leading-5 text-foreground">{text}</Text>
        {signature ? (
          <Text
            className="text-sm text-brand"
            onPress={() => openLink(`https://solscan.io/tx/${signature}`)}
            style={MONO}
          >
            View on Solscan
          </Text>
        ) : null}
      </View>
    </View>
  )
}

// The finished payment, on both sides: what was paid, to or from whom, and the proof on Solana.
export function PaidPanel({
  detail,
  signature,
  title,
  amount,
}: {
  title: string
  amount: string
  detail: string
  signature: string
}) {
  const { isLight } = useTheme()
  return (
    <View accessibilityLiveRegion="polite" className="items-center gap-3 rounded-3xl bg-pass/10 px-5 py-6">
      <Ionicons color={isLight ? '#047857' : '#34D399'} name="checkmark-circle" size={56} />
      <Text className="text-base font-semibold text-foreground">{title}</Text>
      <Text
        className="font-bold text-foreground"
        style={[NUMERIC, { fontSize: 36, letterSpacing: -1, lineHeight: 44 }]}
      >
        {amount}
      </Text>
      <Text className="text-center text-sm leading-5 text-muted">{detail}</Text>
      <Text
        className="min-h-12 py-3 text-sm text-brand"
        onPress={() => openLink(`https://solscan.io/tx/${signature}`)}
        style={MONO}
      >
        View on Solscan
      </Text>
    </View>
  )
}
