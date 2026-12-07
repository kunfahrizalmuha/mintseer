import { Stack } from 'expo-router/stack'

import { ClusterUiSelect } from '@/features/cluster/ui/cluster-ui-select'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiHeaderTitle } from '@/features/shell/ui/shell-ui-page-header'

export const unstable_settings = { initialRouteName: 'index' }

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
          headerRight: () => <ClusterUiSelect contentWidth={300} triggerClassName="min-h-10 rounded-full bg-surface px-3.5 py-2" />,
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
          headerRight: () => <ClusterUiSelect contentWidth={300} triggerClassName="min-h-10 rounded-full bg-surface px-3.5 py-2" />,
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
      <Stack.Screen name="cluster" options={{ title: 'Network' }} />
    </Stack>
  )
}
