import Ionicons from '@expo/vector-icons/Ionicons'
import { type Href, router } from 'expo-router'
import { useState, useSyncExternalStore } from 'react'
import { Linking, Pressable, View } from 'react-native'

import { newTab } from '@/features/browser/data-access/browser-store'
import { logEvent, settingsStore, updateSettings } from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ActionButton, CloseButton } from '@/features/shell/ui/action-button'
import { Popup } from '@/features/shell/ui/sheet'
import { Text } from '@/features/shell/ui/text'

// One way to open every link in the app.
// - Social media (X, Telegram, Discord and others) goes straight to its app; Android falls back to the phone's
//   browser when the app is not installed.
// - Websites open in a new tab of the Mintseer browser or in the phone's browser. The first time the user is
//   asked which, and the choice can be remembered and changed later in Settings.

export type LinkOpenMode = 'ask' | 'mintseer' | 'phone'

const SOCIAL = [
  'x.com',
  'twitter.com',
  't.me',
  'telegram.me',
  'telegram.org',
  'discord.gg',
  'discord.com',
  'instagram.com',
  'facebook.com',
  'youtube.com',
  'youtu.be',
  'tiktok.com',
  'reddit.com',
  'linkedin.com',
  'threads.net',
  'warpcast.com',
]

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^(www|m|mobile)\./, '')
  } catch {
    return ''
  }
}

export function isSocialLink(url: string): boolean {
  const host = hostOf(url)
  return SOCIAL.some((s) => host === s || host.endsWith(`.${s}`))
}

function openOutside(url: string) {
  void Linking.openURL(url).catch(() => undefined)
}

// Always a new tab, so the page the user had open in the browser stays where it was.
function openInMintseer(url: string) {
  newTab(url)
  router.navigate('/browser' as Href)
}

let pending: string | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function openLink(url: string) {
  if (!/^https?:\/\//i.test(url)) return
  if (isSocialLink(url)) return openOutside(url)
  const mode = settingsStore.get().linkOpen ?? 'ask'
  if (mode === 'mintseer') return openInMintseer(url)
  if (mode === 'phone') return openOutside(url)
  pending = url
  emit()
}

export const LINK_MODE_LABEL: Record<LinkOpenMode, string> = {
  ask: 'Ask every time',
  mintseer: 'Mintseer browser',
  phone: "Phone's browser",
}

function Checkbox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const { onAccentColor } = useTheme()
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      className="min-h-11 flex-row items-center gap-3"
      hitSlop={6}
      onPress={() => onChange(!checked)}
    >
      <View className={`h-6 w-6 items-center justify-center rounded-md border-2 ${checked ? 'border-accent bg-accent' : 'border-muted'}`}>
        {checked ? <Ionicons color={onAccentColor} name="checkmark" size={16} /> : null}
      </View>
      <Text className="flex-1 text-sm text-foreground">Remember my choice. Change it later in Settings.</Text>
    </Pressable>
  )
}

// Mounted once at the root: asks where to open a website.
export function LinkChooser() {
  const { tintColor } = useTheme()
  const url = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => pending,
  )
  const [remember, setRemember] = useState(false)
  const close = () => {
    pending = null
    emit()
  }
  const choose = (mode: 'mintseer' | 'phone') => {
    const target = url
    if (remember) {
      updateSettings({ linkOpen: mode })
      logEvent('settings', 'Links open with', LINK_MODE_LABEL[mode])
    }
    setRemember(false)
    close()
    if (!target) return
    if (mode === 'mintseer') openInMintseer(target)
    else openOutside(target)
  }
  return (
    <Popup onClose={close} open={Boolean(url)}>
      <View className="gap-4 p-5">
        <View className="flex-row items-start justify-between gap-3">
          <View className="h-14 w-14 items-center justify-center rounded-full bg-brand/15">
            <Ionicons color={tintColor} name="open-outline" size={26} />
          </View>
          <CloseButton onPress={close} />
        </View>
        <View className="gap-1.5">
          <Text accessibilityRole="header" className="text-xl font-semibold text-foreground">
            Open this link with
          </Text>
          <Text className="text-sm text-muted" numberOfLines={2}>
            {url ? hostOf(url) || url : ''}
          </Text>
        </View>
        <View className="gap-3">
          <ActionButton icon="shield-checkmark" label="Mintseer browser, new tab" onPress={() => choose('mintseer')} />
          <ActionButton icon="globe-outline" iconRight="open-outline" label="Phone's browser" onPress={() => choose('phone')} tone="soft" />
        </View>
        <Checkbox checked={remember} onChange={setRemember} />
      </View>
    </Popup>
  )
}
