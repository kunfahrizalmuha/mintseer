import '../global.css'

import Ionicons from '@expo/vector-icons/Ionicons'
import * as Notifications from 'expo-notifications'
import * as QuickActions from 'expo-quick-actions'
import { useQuickActionRouting } from 'expo-quick-actions/router'
import { type Href, useRouter } from 'expo-router'
import { Tabs } from 'expo-router/js-tabs'
import type { ComponentProps } from 'react'
import type { ColorValue } from 'react-native'
import { useEffect } from 'react'

import { AppProviders } from '@/features/core/data-access/app-providers'
import { logEvent, useSettings } from '@/features/settings/data-access/app-store'
import { AppLockGate } from '@/features/settings/settings-screens'
import { LinkChooser } from '@/features/shell/data-access/open-link'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { TourPopup } from '@/features/tour/tour'
import { WalletHelpSheet } from '@/features/wallet-help/wallet-help'
import { XrayChooser } from '@/features/xray/xray-chooser'
import { registerWatchCheck } from '@/features/watch/data-access/background-check'
import { updateWatch } from '@/features/watch/data-access/watchlist-store'

export default function Layout() {
  return (
    <AppProviders>
      <AppEffects />
      <CurrencyKeyedTabs />
      <WalletHelpSheet />
      <TourPopup />
      <LinkChooser />
      <XrayChooser />
      <AppLockGate />
    </AppProviders>
  )
}

// Long-press shortcuts on the app icon, opening a token from a tapped alert, and the background watch check.
function AppEffects() {
  const router = useRouter()
  const lastResponse = Notifications.useLastNotificationResponse()
  useQuickActionRouting()

  useEffect(() => {
    void QuickActions.setItems([
      { id: 'scan-qr', params: { href: '/camera' }, title: 'Scan QR code' },
      { id: 'watchlist', params: { href: '/watch' }, title: 'Watchlist' },
      { id: 'discover', params: { href: '/discover' }, title: 'New tokens' },
    ]).catch(() => undefined)
    // The background check also looks for new Mintseer versions, so it runs even with an empty watchlist.
    void registerWatchCheck().catch(() => false)
  }, [])

  useEffect(() => {
    if (!lastResponse) return
    const data = lastResponse.notification.request.content.data ?? {}
    const url = typeof data.url === 'string' ? data.url : ''
    const mint = typeof data.mint === 'string' ? data.mint : url.split('/token/')[1]
    // The Snooze button silences this token's alerts for an hour.
    if (lastResponse.actionIdentifier === 'snooze' && mint) {
      updateWatch(mint, { snoozedUntil: Date.now() + 60 * 60 * 1000 })
      logEvent('alert', 'Alerts snoozed for 1 hour', mint.slice(0, 4) + '...')
      router.navigate('/watch' as Href)
      return
    }
    if (url.endsWith('/update')) {
      router.navigate('/' as Href)
      return
    }
    if (mint) router.push({ params: { mint }, pathname: '/token/[mint]' })
    else if (url.endsWith('/watch')) router.navigate('/watch' as Href)
  }, [lastResponse, router])

  return null
}

type IconName = ComponentProps<typeof Ionicons>['name']

function tabIcon(active: IconName, inactive: IconName) {
  function TabIcon({ color, focused, size }: { color: ColorValue; focused: boolean; size: number }) {
    return <Ionicons color={color as string} name={focused ? active : inactive} size={size} />
  }
  return TabIcon
}

// Changing the display currency remounts the tabs so every amount re-renders in the new currency.
function CurrencyKeyedTabs() {
  const { currency } = useSettings()
  return <AppTabs key={currency} />
}

function AppTabs() {
  const { backgroundColor, isDark, mutedColor, tintColor } = useTheme()

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor },
        tabBarActiveTintColor: tintColor,
        tabBarHideOnKeyboard: true,
        tabBarInactiveTintColor: mutedColor,
        tabBarStyle: { backgroundColor, borderTopColor: isDark ? '#262626' : '#E5E5E5' },
      }}
    >
      <Tabs.Screen name="(scan)" options={{ tabBarIcon: tabIcon('scan', 'scan-outline'), title: 'Scan' }} />
      <Tabs.Screen name="discover" options={{ tabBarIcon: tabIcon('compass', 'compass-outline'), title: 'Explore' }} />
      <Tabs.Screen name="watch" options={{ tabBarIcon: tabIcon('eye', 'eye-outline'), title: 'Watch' }} />
      <Tabs.Screen name="wallet" options={{ tabBarIcon: tabIcon('wallet', 'wallet-outline'), title: 'Wallet' }} />
      <Tabs.Screen name="browser" options={{ tabBarIcon: tabIcon('globe', 'globe-outline'), title: 'Browser' }} />
    </Tabs>
  )
}
