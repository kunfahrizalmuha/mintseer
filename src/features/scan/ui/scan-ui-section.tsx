import Ionicons from '@expo/vector-icons/Ionicons'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { type PropsWithChildren, type ReactNode, useEffect, useState } from 'react'

import { openLink } from '@/features/shell/data-access/open-link'
import { Pressable, View } from 'react-native'
import { createMMKV } from 'react-native-mmkv'
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { shortAddress } from '@/features/scan/util/format'

import { MONO, NUMERIC } from './scan-ui-tokens'
import { Text } from '@/features/shell/ui/text'

export { openLink }

// Lets other parts of a screen open a hidden section (the report's jump buttons do this before scrolling to it).
const openers = new Map<string, () => void>()
export function revealSection(prefix: string) {
  openers.forEach((open, key) => {
    if (key === prefix || key.startsWith(`${prefix}-`)) open()
  })
}

// Which report sections the user opened or closed, kept on the phone so the report opens the way they left it.
const layout = createMMKV({ id: 'mintseer-ui' })

type SectionProps = PropsWithChildren<{
  title: string
  note?: string
  icon?: React.ComponentProps<typeof Ionicons>['name']
  // With a key the section can be hidden and shown; its state is remembered under that key.
  collapseKey?: string
  defaultOpen?: boolean
}>

export function ScanUiSection({ children, collapseKey, defaultOpen = true, icon, note, title }: SectionProps) {
  const { mutedColor, tintColor } = useTheme()
  const [open, setOpen] = useState(() =>
    collapseKey ? (layout.getBoolean(`open:${collapseKey}`) ?? defaultOpen) : true,
  )
  const turn = useSharedValue(open ? 1 : 0)
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 180}deg` }] }))

  useEffect(() => {
    if (!collapseKey) return
    openers.set(collapseKey, () => {
      setOpen(true)
      turn.set(withTiming(1, { duration: 200 }))
      layout.set(`open:${collapseKey}`, true)
    })
    return () => {
      openers.delete(collapseKey)
    }
  }, [collapseKey, turn])

  const toggle = () => {
    const next = !open
    setOpen(next)
    turn.set(withTiming(next ? 1 : 0, { duration: 200 }))
    if (collapseKey) layout.set(`open:${collapseKey}`, next)
    void Haptics.selectionAsync().catch(() => undefined)
  }

  const heading = (
    <View className="gap-1">
      <View className="flex-row items-center gap-2">
        {icon ? <Ionicons color={tintColor} name={icon} size={20} /> : null}
        <Text accessibilityRole="header" className="flex-1 text-[19px] font-semibold text-foreground">
          {title}
        </Text>
        {collapseKey ? (
          <Animated.View style={chevron}>
            <Ionicons color={mutedColor} name="chevron-down" size={20} />
          </Animated.View>
        ) : null}
      </View>
      {note ? <Text className="text-sm leading-5 text-muted">{note}</Text> : null}
    </View>
  )

  return (
    <View className="gap-3">
      {collapseKey ? (
        <Pressable
          accessibilityHint={open ? 'Hides this section' : 'Shows this section'}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          className="min-h-12 justify-center"
          onPress={toggle}
        >
          {heading}
        </Pressable>
      ) : (
        heading
      )}
      {open ? (
        <Animated.View entering={FadeInDown.duration(220)}>
          <View className="rounded-3xl bg-surface">{children}</View>
        </Animated.View>
      ) : null}
    </View>
  )
}

export function ScanUiDivider() {
  return <View className="h-px bg-surface-secondary" />
}

// One label and value row. Values use tabular numerals so columns line up.
export function ScanUiStatRow({
  icon,
  label,
  value,
  valueClassName,
}: {
  icon?: React.ComponentProps<typeof Ionicons>['name']
  label: string
  value: ReactNode
  valueClassName?: string
}) {
  return (
    <View className="min-h-12 flex-row items-center justify-between gap-4 px-4 py-3">
      <View className="flex-row items-center gap-2">
        {icon ? <Ionicons color="#737373" name={icon} size={16} /> : null}
        <Text className="text-sm text-muted">{label}</Text>
      </View>
      {typeof value === 'string' ? (
        <Text
          className={valueClassName ?? 'shrink text-right text-base font-medium text-foreground'}
          style={NUMERIC}
        >
          {value}
        </Text>
      ) : (
        value
      )}
    </View>
  )
}

export function ScanUiLinkRow({ hint, label, url }: { label: string; hint?: string; url: string }) {
  const { mutedColor } = useTheme()
  return (
    <Pressable
      accessibilityHint="Opens the link"
      accessibilityRole="link"
      android_ripple={{ color: '#80808033' }}
      className="min-h-12 flex-row items-center gap-3 px-4 py-3"
      onPress={() => openLink(url)}
    >
      <View className="flex-1 gap-0.5">
        <Text className="text-base text-brand">{label}</Text>
        {hint ? (
          <Text className="text-xs text-muted" numberOfLines={1}>
            {hint}
          </Text>
        ) : null}
      </View>
      <Ionicons color={mutedColor} name="open-outline" size={18} />
    </Pressable>
  )
}

// 'center' is the wallet header pill, centered under the balance.
export function ScanUiAddress({
  address,
  align = 'start',
  label = 'Copy address',
}: {
  address: string
  label?: string
  align?: 'start' | 'center'
}) {
  const { mutedColor } = useTheme()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  return (
    <Pressable
      accessibilityLabel={`${label}: ${address}`}
      accessibilityRole="button"
      className={
        align === 'center'
          ? 'min-h-11 flex-row items-center justify-center gap-2 self-center rounded-full bg-surface px-4 py-2'
          : 'min-h-12 flex-row items-center gap-2 self-start rounded-md py-2 pr-2'
      }
      hitSlop={4}
      onPress={async () => {
        await Clipboard.setStringAsync(address)
        void Haptics.selectionAsync()
        setCopied(true)
      }}
    >
      <Text className="text-sm text-muted" style={MONO}>
        {shortAddress(address)}
      </Text>
      <Ionicons color={mutedColor} name={copied ? 'checkmark' : 'copy-outline'} size={16} />
      {copied ? <Text className="text-xs text-muted">Copied</Text> : null}
    </Pressable>
  )
}
