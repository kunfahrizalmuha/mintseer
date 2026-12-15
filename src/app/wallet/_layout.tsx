import Ionicons from '@expo/vector-icons/Ionicons'
import { type Href, useRouter } from 'expo-router'
import { Stack } from 'expo-router/stack'
import { Pressable } from 'react-native'

import { ClusterUiSelect } from '@/features/cluster/ui/cluster-ui-select'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiHeaderTitle } from '@/features/shell/ui/shell-ui-page-header'

export const unstable_settings = { initialRouteName: 'index' }

// A payment opened from outside the app (an NFC sticker, a link from another app) can be the first screen of the
// Wallet tab, with nothing underneath to go back to. Then the header still offers a way home.
function BackToWallet({ tintColor }: { tintColor?: string }) {
  const router = useRouter()
  return (
    <Pressable
      accessibilityLabel="Back to wallet"
      accessibilityRole="button"
      className="min-h-12 min-w-12 items-center justify-center"
      hitSlop={8}
      onPress={() => router.replace('/wallet' as Href)}
    >
      <Ionicons color={tintColor} name="arrow-back" size={24} />
    </Pressable>
  )
}

export default function WalletLayout() {
  const { foregroundColor, navigationHeaderOptions, tintColor } = useTheme()

  return (
    <Stack
      screenOptions={{
        gestureEnabled: true,
        ...navigationHeaderOptions,
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          headerRight: () => (
            <ClusterUiSelect contentWidth={300} triggerClassName="min-h-10 rounded-full bg-surface px-3.5 py-2" />
          ),
          headerTitle: () => (
            <ShellUiHeaderTitle
              foregroundColor={foregroundColor}
              icon="wallet-outline"
              tintColor={tintColor}
              title="Wallet"
            />
          ),
          title: 'Wallet',
        }}
      />
      <Stack.Screen
        name="activity"
        options={{
          headerRight: () => (
            <ClusterUiSelect contentWidth={300} triggerClassName="min-h-10 rounded-full bg-surface px-3.5 py-2" />
          ),
          headerTitle: () => (
            <ShellUiHeaderTitle
              foregroundColor={foregroundColor}
              icon="time-outline"
              tintColor={tintColor}
              title="Activity"
            />
          ),
          title: 'Activity',
        }}
      />
      <Stack.Screen name="profiles" options={{ title: 'Wallets' }} />
      <Stack.Screen name="receive" options={{ title: 'Receive' }} />
      <Stack.Screen name="send" options={{ title: 'Send SOL' }} />
      <Stack.Screen
        name="pay"
        options={({ navigation }) => ({
          // Only when this stack has no screen under it (canGoBack() also counts going back to another tab, which
          // gives no back arrow here): otherwise the normal back arrow stays.
          headerLeft: navigation.getState().index > 0 ? undefined : () => <BackToWallet tintColor={tintColor} />,
          title: 'Pay',
        })}
      />
      <Stack.Screen
        name="get-paid"
        options={({ navigation }) => ({
          headerLeft: navigation.getState().index > 0 ? undefined : () => <BackToWallet tintColor={tintColor} />,
          title: 'Get paid',
        })}
      />
      <Stack.Screen name="cluster" options={{ title: 'Network' }} />
      <Stack.Screen name="create" options={{ title: 'New wallet' }} />
      <Stack.Screen name="import" options={{ title: 'Import wallet' }} />
      <Stack.Screen name="backup" options={{ title: 'Recovery words' }} />
      <Stack.Screen name="deposit" options={{ title: 'Add money' }} />
    </Stack>
  )
}
