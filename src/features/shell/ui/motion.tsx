import { type PropsWithChildren, useEffect } from 'react'
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated'

// Shared motion vocabulary (DESIGN.md): short ease-out moves, 200 to 300ms. Reanimated skips entering
// animations when the system "remove animations" setting is on.

const MAX_STAGGER = 8

// A list row or section that settles in, slightly delayed by its position in the list. The first frame of
// delay matters: an entering animation that starts in the same frame as its mount can stay at opacity 0.
export function FadeInItem({
  children,
  className,
  index = 0,
}: PropsWithChildren<{ index?: number; className?: string }>) {
  return (
    <Animated.View className={className} entering={FadeInDown.delay(16 + Math.min(index, MAX_STAGGER) * 45).duration(260)}>
      {children}
    </Animated.View>
  )
}

// The verdict arrives with a small zoom: the one moment the report announces itself.
export function ZoomInItem({ children, className }: PropsWithChildren<{ className?: string }>) {
  return (
    <Animated.View className={className} entering={ZoomIn.duration(280)}>
      {children}
    </Animated.View>
  )
}

// A softly breathing dot that marks live numbers. Plain styles: a className next to an animated style is dropped.
export function PulseDot({ color = '#10B981', size = 8 }: { color?: string; size?: number }) {
  const opacity = useSharedValue(1)
  useEffect(() => {
    opacity.set(withRepeat(withTiming(0.25, { duration: 900 }), -1, true))
  }, [opacity])
  const animated = useAnimatedStyle(() => ({ opacity: opacity.get() }))
  return (
    <Animated.View style={[{ backgroundColor: color, borderRadius: size / 2, height: size, width: size }, animated]} />
  )
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

// A pressable that dips slightly while held, so every tap feels answered.
export function PressableScale({
  children,
  className,
  style,
  ...props
}: PropsWithChildren<PressableProps & { className?: string; style?: StyleProp<ViewStyle> }>) {
  const scale = useSharedValue(1)
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }))
  return (
    <AnimatedPressable
      {...props}
      className={className}
      onPressIn={(e) => {
        scale.set(withTiming(0.97, { duration: 90 }))
        props.onPressIn?.(e)
      }}
      onPressOut={(e) => {
        scale.set(withTiming(1, { duration: 140 }))
        props.onPressOut?.(e)
      }}
      style={[animated, style]}
    >
      {children}
    </AnimatedPressable>
  )
}
