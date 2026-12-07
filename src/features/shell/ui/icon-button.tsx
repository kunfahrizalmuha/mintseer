import Ionicons from '@expo/vector-icons/Ionicons'
import { Button } from 'heroui-native/button'
import type { ComponentProps } from 'react'
import { View } from 'react-native'

import { useTheme } from '@/features/shell/data-access/use-theme'

type Variant = 'primary' | 'secondary' | 'tertiary' | 'outline' | 'ghost' | 'danger' | 'danger-soft'

// A HeroUI button with a leading icon whose color follows the button variant.
export function IconButton({
  className,
  icon,
  isDisabled,
  label,
  onPress,
  size = 'lg',
  variant = 'primary',
}: {
  icon: ComponentProps<typeof Ionicons>['name']
  label: string
  onPress?: () => void
  variant?: Variant
  size?: 'sm' | 'md' | 'lg'
  className?: string
  isDisabled?: boolean
}) {
  const { foregroundColor, isLight, onAccentColor } = useTheme()
  // Icons take the label's color: ink or fog on the primary pill, the danger tone on danger buttons.
  const color =
    variant === 'primary'
      ? onAccentColor
      : variant === 'danger'
        ? onAccentColor
        : variant === 'danger-soft'
          ? isLight
            ? '#B91C1C'
            : '#F87171'
          : foregroundColor
  return (
    <Button className={className} isDisabled={isDisabled} onPress={onPress} size={size} variant={variant}>
      <View className="flex-row items-center justify-center gap-2">
        <Ionicons color={color} name={icon} size={size === 'sm' ? 16 : 20} />
        <Button.Label>{label}</Button.Label>
      </View>
    </Button>
  )
}
