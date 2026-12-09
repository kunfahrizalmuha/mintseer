import Ionicons from '@expo/vector-icons/Ionicons'
import type { ComponentProps } from 'react'
import { View } from 'react-native'

import { useTheme } from '@/features/shell/data-access/use-theme'

import { PressableScale } from './motion'
import { Text } from './text'

type IconName = ComponentProps<typeof Ionicons>['name']

// The button family (DESIGN.md): one fog "primary" pill per screen for the main action; "brand" (azure) for a
// second strong action such as connecting; "soft" for neutral choices; "outline" for optional extras; "danger"
// for removing things. Each carries an icon, on the left by default or on the right for "go on" actions.
export type ButtonTone = 'primary' | 'brand' | 'soft' | 'outline' | 'danger'

const BOX: Record<ButtonTone, string> = {
  brand: 'bg-brand',
  danger: 'bg-fail/15',
  outline: 'border border-brand',
  primary: 'bg-accent',
  soft: 'bg-surface-secondary',
}
const LABEL: Record<ButtonTone, string> = {
  brand: 'text-white',
  danger: 'text-fail',
  outline: 'text-brand',
  primary: 'text-accent-foreground',
  soft: 'text-foreground',
}

export function ActionButton({
  className = '',
  disabled,
  icon,
  iconRight,
  label,
  onPress,
  size = 'lg',
  tone = 'primary',
}: {
  label: string
  onPress: () => void
  tone?: ButtonTone
  icon?: IconName
  iconRight?: IconName
  size?: 'md' | 'lg'
  disabled?: boolean
  className?: string
}) {
  const { foregroundColor, isLight, onAccentColor, tintColor } = useTheme()
  const failColor = isLight ? '#B91C1C' : '#F87171'
  const color =
    tone === 'primary'
      ? onAccentColor
      : tone === 'brand'
        ? '#FFFFFF'
        : tone === 'outline'
          ? tintColor
          : tone === 'danger'
            ? failColor
            : foregroundColor
  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      className={`flex-row items-center justify-center gap-2 rounded-full px-5 ${size === 'lg' ? 'min-h-13' : 'min-h-11'} ${BOX[tone]} ${disabled ? 'opacity-50' : ''} ${className}`}
      disabled={disabled}
      onPress={onPress}
    >
      {icon ? <Ionicons color={color} name={icon} size={size === 'lg' ? 20 : 18} /> : null}
      <Text className={`font-semibold ${size === 'lg' ? 'text-base' : 'text-sm'} ${LABEL[tone]}`} numberOfLines={1}>
        {label}
      </Text>
      {iconRight ? <Ionicons color={color} name={iconRight} size={size === 'lg' ? 20 : 18} /> : null}
    </PressableScale>
  )
}

// A small selectable pill, for picking one of several values.
export function ChoiceChip({
  active,
  icon,
  label,
  onPress,
}: {
  label: string
  onPress: () => void
  active?: boolean
  icon?: IconName
}) {
  const { mutedColor, onAccentColor } = useTheme()
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      className={`min-h-11 flex-row items-center gap-1.5 rounded-full px-4 ${active ? 'bg-accent' : 'bg-surface-secondary'}`}
      onPress={onPress}
    >
      {icon ? <Ionicons color={active ? onAccentColor : mutedColor} name={icon} size={16} /> : null}
      <Text className={`text-sm font-medium ${active ? 'text-accent-foreground' : 'text-foreground'}`}>{label}</Text>
    </PressableScale>
  )
}

export function CloseButton({ label = 'Close', onPress }: { onPress: () => void; label?: string }) {
  const { foregroundColor } = useTheme()
  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityRole="button"
      className="h-11 w-11 items-center justify-center rounded-full bg-surface-secondary"
      onPress={onPress}
    >
      <Ionicons color={foregroundColor} name="close" size={20} />
    </PressableScale>
  )
}

export function ButtonRow({ children }: { children: React.ReactNode }) {
  return <View className="flex-row gap-3">{children}</View>
}
