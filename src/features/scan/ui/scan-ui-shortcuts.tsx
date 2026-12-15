import Ionicons from '@expo/vector-icons/Ionicons'
import { type Href, useRouter } from 'expo-router'
import { type ComponentProps, useState, useSyncExternalStore } from 'react'
import { Pressable, View } from 'react-native'
import { createMMKV } from 'react-native-mmkv'

import { showExploreTab } from '@/features/discover/discover-feature'
import { logEvent } from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { PressableScale } from '@/features/shell/ui/motion'
import { Sheet } from '@/features/shell/ui/sheet'
import { Text } from '@/features/shell/ui/text'
import { openTour } from '@/features/tour/tour'
import { showWatchView } from '@/features/watch/watch-feature-list'
import { openXrayChooser } from '@/features/xray/xray-chooser'

// The round shortcut buttons on the Scan home. The user picks which ones are there: Edit opens a list where each
// shortcut can be added or removed. The choice is kept on the phone.

type IconName = ComponentProps<typeof Ionicons>['name']
type Shortcut = { id: string; label: string; icon: IconName; about: string }

const ALL: Shortcut[] = [
  { about: 'Check the address on your clipboard', icon: 'clipboard-outline', id: 'paste', label: 'Paste' },
  { about: 'Scan a token QR code', icon: 'qr-code-outline', id: 'qr', label: 'Scan QR' },
  { about: 'Tokens traders look at most right now', icon: 'flame-outline', id: 'trending', label: 'Trending' },
  { about: 'Tokens you watch and their alerts', icon: 'eye-outline', id: 'watchlist', label: 'Watchlist' },
  { about: 'Crypto news', icon: 'newspaper-outline', id: 'news', label: 'News' },
  { about: 'Tokenized stocks on Solana', icon: 'business-outline', id: 'stocks', label: 'Stocks' },
  { about: 'Largest Solana coins', icon: 'podium-outline', id: 'top', label: 'Top' },
  { about: 'Pools created in the last hours', icon: 'sparkles-outline', id: 'new', label: 'New' },
  { about: 'Swap one token for another', icon: 'swap-horizontal-outline', id: 'swap', label: 'Swap' },
  { about: 'Your balances and history', icon: 'wallet-outline', id: 'wallet', label: 'Wallet' },
  { about: 'What any wallet holds and how risky it is', icon: 'scan-circle-outline', id: 'xray', label: 'X-ray' },
  { about: 'Follow traders and copy their trades', icon: 'people-outline', id: 'copy', label: 'Traders' },
  { about: 'Pay a shop or a friend with any token, settled in USDC', icon: 'card-outline', id: 'pay', label: 'Pay' },
  {
    about: 'Take a payment in your currency, received as USDC',
    icon: 'storefront-outline',
    id: 'getpaid',
    label: 'Get paid',
  },
  { about: 'Buy with a card, or move money in from an exchange', icon: 'add-circle-outline', id: 'deposit', label: 'Add money' },
  { about: 'Send SOL', icon: 'paper-plane-outline', id: 'send', label: 'Send' },
  { about: 'Your address and QR code', icon: 'download-outline', id: 'receive', label: 'Receive' },
  { about: 'Open Solana dApps with a site check', icon: 'globe-outline', id: 'browser', label: 'Browser' },
  { about: 'Alert thresholds and the morning summary', icon: 'notifications-outline', id: 'alerts', label: 'Alerts' },
  { about: 'Everything Mintseer did on this phone', icon: 'list-outline', id: 'activity', label: 'Activity' },
  { about: 'The how-to tour', icon: 'help-circle-outline', id: 'tour', label: 'How to' },
  { about: 'Currency, network, theme and more', icon: 'settings-outline', id: 'settings', label: 'Settings' },
]
const DEFAULT = ['paste', 'qr', 'pay', 'getpaid', 'trending', 'watchlist', 'news', 'stocks', 'swap', 'xray', 'copy']
const MAX = 15

const storage = createMMKV({ id: 'mintseer-ui' })
const KEY = 'shortcuts'
const listeners = new Set<() => void>()
let chosen: string[] = read()

function read(): string[] {
  try {
    const raw = storage.getString(KEY)
    const ids = raw ? (JSON.parse(raw) as string[]) : DEFAULT
    return ids.filter((id) => ALL.some((s) => s.id === id))
  } catch {
    return DEFAULT
  }
}

function save(next: string[]) {
  chosen = next
  storage.set(KEY, JSON.stringify(next))
  listeners.forEach((l) => l())
}

function Round({
  dashed,
  icon,
  label,
  onPress,
}: {
  icon: IconName
  label: string
  onPress: () => void
  dashed?: boolean
}) {
  const { foregroundColor, mutedColor } = useTheme()
  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityRole="button"
      className="w-1/4 items-center gap-2"
      onPress={onPress}
    >
      <View
        className={`h-14 w-14 items-center justify-center rounded-full ${dashed ? 'border border-dashed border-muted' : 'bg-surface'}`}
      >
        <Ionicons color={dashed ? mutedColor : foregroundColor} name={icon} size={24} />
      </View>
      <Text className={`text-xs font-medium ${dashed ? 'text-muted' : 'text-foreground'}`} numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  )
}

export function ScanUiShortcuts({ onPaste }: { onPaste: () => void }) {
  const router = useRouter()
  const { foregroundColor, isLight, tintColor } = useTheme()
  const ids = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => chosen,
  )
  const [editing, setEditing] = useState(false)

  const explore = (tab: 'trending' | 'new' | 'top' | 'stocks' | 'news') => {
    showExploreTab(tab)
    router.navigate('/discover' as Href)
  }
  const run: Record<string, () => void> = {
    activity: () => router.push('/settings/activity' as Href),
    alerts: () => router.push('/settings/alerts' as Href),
    browser: () => router.navigate('/browser' as Href),
    new: () => explore('new'),
    news: () => explore('news'),
    paste: onPaste,
    pay: () => router.push('/wallet/pay' as Href),
    getpaid: () => router.push('/wallet/get-paid' as Href),
    deposit: () => router.push('/wallet/deposit' as Href),
    qr: () => router.push('/camera'),
    receive: () => router.push('/wallet/receive' as Href),
    send: () => router.push('/wallet/send' as Href),
    settings: () => router.push('/settings' as Href),
    stocks: () => explore('stocks'),
    swap: () => router.push('/trade/select' as Href),
    top: () => explore('top'),
    tour: openTour,
    trending: () => explore('trending'),
    wallet: () => router.navigate('/wallet' as Href),
    watchlist: () => router.navigate('/watch' as Href),
    copy: () => {
      showWatchView('traders')
      router.navigate('/watch' as Href)
    },
    xray: openXrayChooser,
  }

  const toggle = (id: string) => {
    const on = ids.includes(id)
    if (on && ids.length === 1) return
    if (!on && ids.length >= MAX) return
    save(on ? ids.filter((x) => x !== id) : [...ids, id])
    logEvent('settings', on ? 'Removed a shortcut' : 'Added a shortcut', ALL.find((s) => s.id === id)?.label)
  }
  const red = isLight ? '#B91C1C' : '#F87171'
  const shown = ALL.filter((s) => ids.includes(s.id)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))

  return (
    <View className="flex-row flex-wrap gap-y-5">
      {shown.map((s) => (
        <Round icon={s.icon} key={s.id} label={s.label} onPress={run[s.id]} />
      ))}
      <Round dashed icon="add" label="Edit" onPress={() => setEditing(true)} />

      <Sheet
        onClose={() => setEditing(false)}
        open={editing}
        subtitle={`${ids.length} of ${MAX} shortcuts on your Scan screen. Tap to add or remove.`}
        title="Your shortcuts"
      >
        <View className="overflow-hidden rounded-3xl bg-background">
          {ALL.map((s, index) => {
            const on = ids.includes(s.id)
            const locked = (on && ids.length === 1) || (!on && ids.length >= MAX)
            return (
              <Pressable
                accessibilityLabel={`${s.label}. ${on ? 'Remove' : 'Add'}`}
                accessibilityRole="button"
                accessibilityState={{ disabled: locked, selected: on }}
                android_ripple={{ color: '#80808026' }}
                className={`min-h-16 flex-row items-center gap-3 px-4 py-2.5 ${index ? 'border-t border-border' : ''} ${locked ? 'opacity-50' : ''}`}
                key={s.id}
                onPress={() => toggle(s.id)}
              >
                <View className="h-11 w-11 items-center justify-center rounded-full bg-surface-secondary">
                  <Ionicons color={foregroundColor} name={s.icon} size={20} />
                </View>
                <View className="flex-1 gap-0.5">
                  <Text className="text-base font-semibold text-foreground">{s.label}</Text>
                  <Text className="text-sm text-muted" numberOfLines={1}>
                    {s.about}
                  </Text>
                </View>
                <View
                  className={`min-h-9 flex-row items-center gap-1 rounded-full px-3 ${on ? 'bg-fail/10' : 'bg-brand/15'}`}
                >
                  <Ionicons color={on ? red : tintColor} name={on ? 'remove' : 'add'} size={16} />
                  <Text className={`text-xs font-semibold ${on ? 'text-fail' : 'text-brand'}`}>
                    {on ? 'Remove' : 'Add'}
                  </Text>
                </View>
              </Pressable>
            )
          })}
        </View>
      </Sheet>
    </View>
  )
}
