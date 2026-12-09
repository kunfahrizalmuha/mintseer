import type { ReactNode } from 'react'
import { Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native'
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { CloseButton } from './action-button'
import { Text } from './text'

// A bottom sheet for editing or choosing: slides up over a dimmed screen, closes on the backdrop, Back or X.
export function Sheet({
  children,
  onClose,
  open,
  subtitle,
  title,
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
}) {
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  return (
    <Modal animationType="fade" onRequestClose={onClose} statusBarTranslucent transparent visible={open}>
      <Pressable accessibilityLabel="Close" className="flex-1 bg-black/60" onPress={onClose} />
      <Animated.View
        className="rounded-t-3xl bg-surface"
        entering={FadeInDown.duration(240)}
        style={{ maxHeight: height * 0.88 }}
      >
        <View className="flex-row items-start gap-3 px-5 pb-3 pt-5">
          <View className="flex-1 gap-0.5">
            <Text accessibilityRole="header" className="text-xl font-semibold text-foreground">
              {title}
            </Text>
            {subtitle ? <Text className="text-sm leading-5 text-muted">{subtitle}</Text> : null}
          </View>
          <CloseButton onPress={onClose} />
        </View>
        <ScrollView
          contentContainerStyle={{ gap: 20, paddingBottom: insets.bottom + 20, paddingHorizontal: 20 }}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      </Animated.View>
    </Modal>
  )
}

// A centered popup card for short notices and choices.
export function Popup({ children, onClose, open }: { open: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Modal animationType="fade" onRequestClose={onClose} statusBarTranslucent transparent visible={open}>
      <View className="flex-1 items-center justify-center px-5">
        <Pressable accessibilityLabel="Close" className="absolute inset-0 bg-black/70" onPress={onClose} />
        <Animated.View className="w-full max-w-105 overflow-hidden rounded-3xl bg-surface" entering={ZoomIn.duration(220)}>
          {children}
        </Animated.View>
      </View>
    </Modal>
  )
}
