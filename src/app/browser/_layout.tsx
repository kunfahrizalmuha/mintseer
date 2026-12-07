import { Stack } from 'expo-router/stack'

import { useTheme } from '@/features/shell/data-access/use-theme'

export const unstable_settings = { initialRouteName: 'index' }

export default function BrowserLayout() {
  const { navigationHeaderOptions } = useTheme()
  return (
    <Stack screenOptions={navigationHeaderOptions}>
      <Stack.Screen name="index" options={{ headerShown: false, title: 'Browser' }} />
      <Stack.Screen name="connected-apps" options={{ title: 'Connected apps' }} />
    </Stack>
  )
}
