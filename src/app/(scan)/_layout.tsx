import Ionicons from '@expo/vector-icons/Ionicons'
import { type Href, useRouter } from 'expo-router'
import { Stack } from 'expo-router/stack'
import { Pressable, View } from 'react-native'

import { useTheme } from '@/features/shell/data-access/use-theme'
import { BrandLockup } from '@/features/shell/ui/brand-mark'
import { openTour } from '@/features/tour/tour'

// Screens opened straight from a link, alert or shortcut still get the Scan home underneath, so Back and a tap
// on the Scan tab always lead home.
export const unstable_settings = { initialRouteName: 'index' }

export default function ScanLayout() {
  const { foregroundColor, navigationHeaderOptions } = useTheme()
  const router = useRouter()

  return (
    <Stack screenOptions={{ gestureEnabled: true, ...navigationHeaderOptions }}>
      <Stack.Screen
        name="index"
        options={{
          headerTitle: () => <BrandLockup />,
          headerRight: () => (
            <View className="flex-row gap-2">
              <Pressable
                accessibilityLabel="How to use Mintseer"
                accessibilityRole="button"
                className="h-11 w-11 items-center justify-center rounded-full bg-surface"
                hitSlop={4}
                onPress={openTour}
              >
                <Ionicons color={foregroundColor} name="help" size={20} />
              </Pressable>
            <Pressable
              accessibilityLabel="Settings"
              accessibilityRole="button"
              className="h-11 w-11 items-center justify-center rounded-full bg-surface"
              hitSlop={4}
              onPress={() => router.push('/settings' as Href)}
            >
              <Ionicons color={foregroundColor} name="settings-outline" size={20} />
            </Pressable>
            </View>
          ),
          title: 'Scan',
        }}
      />
      <Stack.Screen name="token/[mint]" options={{ title: 'Token check' }} />
      <Stack.Screen name="wallet-xray/[address]" options={{ title: 'Wallet X-ray' }} />
      <Stack.Screen
        name="camera"
        options={{ animation: 'fade', headerShown: false, presentation: 'fullScreenModal' }}
      />
      <Stack.Screen name="coin/[id]" options={{ title: 'Coin' }} />
      <Stack.Screen name="stock/[id]" options={{ title: 'Tokenized stock' }} />
      <Stack.Screen name="trade/[mint]" options={{ title: 'Trade' }} />
      <Stack.Screen name="trade/select" options={{ title: 'Swap' }} />
      {/* Settings and template wallet tools have their own stacks and headers. */}
      <Stack.Screen name="settings" options={{ headerShown: false }} />
      <Stack.Screen name="tools" options={{ headerShown: false }} />
    </Stack>
  )
}
