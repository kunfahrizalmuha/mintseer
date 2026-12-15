import Ionicons from '@expo/vector-icons/Ionicons'
import * as Clipboard from 'expo-clipboard'
import { router } from 'expo-router'
import { useState, useSyncExternalStore } from 'react'
import { Pressable, View } from 'react-native'
import { createMMKV } from 'react-native-mmkv'

import { shortAddress } from '@/features/scan/util/format'
import { isSolanaAddress, parseScanInput } from '@/features/scan/util/parse-scan-input'
import { MONO } from '@/features/scan/ui/scan-ui-tokens'
import { useProfiles } from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ActionButton } from '@/features/shell/ui/action-button'
import { Sheet } from '@/features/shell/ui/sheet'
import { Text, TextInput } from '@/features/shell/ui/text'

// "X-ray which wallet?" One of the user's own wallets, or any other Solana address: pasted, typed, or picked from
// the last few that were looked at.

const storage = createMMKV({ id: 'mintseer-ui' })
const RECENT = 'xray-recent'
const listeners = new Set<() => void>()
let open = false
const emit = () => listeners.forEach((l) => l())

export function openXrayChooser() {
  open = true
  emit()
}

function close() {
  open = false
  emit()
}

export function recentXrays(): string[] {
  try {
    return (JSON.parse(storage.getString(RECENT) ?? '[]') as string[]).filter(isSolanaAddress).slice(0, 6)
  } catch {
    return []
  }
}

export function rememberXray(address: string) {
  storage.set(RECENT, JSON.stringify([address, ...recentXrays().filter((a) => a !== address)].slice(0, 6)))
}

function go(address: string) {
  close()
  router.push({ params: { address }, pathname: '/wallet-xray/[address]' })
}

function WalletRow({ address, first, hint, label, onPress }: { address: string; label: string; hint: string; onPress: () => void; first: boolean }) {
  const { mutedColor } = useTheme()
  return (
    <Pressable
      accessibilityLabel={`X-ray ${label}, ${shortAddress(address)}`}
      accessibilityRole="button"
      android_ripple={{ color: '#80808026' }}
      className={`min-h-16 flex-row items-center gap-3 px-4 py-3 ${first ? '' : 'border-t border-border'}`}
      onPress={onPress}
    >
      <View className="h-11 w-11 items-center justify-center rounded-full bg-brand/15">
        <Text className="text-base font-bold text-brand">{label.slice(0, 1).toUpperCase()}</Text>
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
          {label}
        </Text>
        <Text className="text-xs text-muted" numberOfLines={1}>
          <Text className="text-xs text-muted" style={MONO}>
            {shortAddress(address)}
          </Text>
          {' · '}
          {hint}
        </Text>
      </View>
      <Ionicons color={mutedColor} name="scan-circle-outline" size={22} />
    </Pressable>
  )
}

export function XrayChooser() {
  const visible = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => open,
  )
  const { active, items } = useProfiles()
  const { mutedColor, tintColor } = useTheme()
  const [input, setInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const mine = [...items].sort((a, b) => Number(b.address === active) - Number(a.address === active))
  const recent = visible ? recentXrays().filter((a) => !items.some((p) => p.address === a)) : []

  const submit = (value = input) => {
    const parsed = parseScanInput(value)
    if (!parsed.ok) return setError('That is not a Solana address. A wallet address is 32 to 44 letters and numbers.')
    setError(null)
    setInput('')
    go(parsed.mint)
  }

  return (
    <Sheet
      onClose={close}
      open={visible}
      subtitle="See what a wallet holds, what it made or lost, and how risky its tokens are. Any Solana wallet works."
      title="X-ray which wallet?"
    >
      {mine.length ? (
        <View className="gap-2">
          <Text className="text-sm font-semibold text-muted">Your wallets</Text>
          <View className="overflow-hidden rounded-3xl bg-background">
            {mine.map((p, index) => (
              <WalletRow
                address={p.address}
                first={index === 0}
                hint={p.address === active ? 'This wallet, in use now' : p.kind === 'connected' ? 'Connected wallet' : p.kind === 'local' ? 'On this phone' : 'Watch-only'}
                key={p.address}
                label={p.label}
                onPress={() => go(p.address)}
              />
            ))}
          </View>
        </View>
      ) : null}

      <View className="gap-2">
        <Text className="text-sm font-semibold text-muted">Another wallet</Text>
        <View className={`min-h-14 flex-row items-center gap-2 rounded-full bg-background pl-4 pr-1.5 ${error ? 'border border-fail' : ''}`}>
          <Ionicons color={mutedColor} name="search" size={18} />
          <TextInput
            accessibilityLabel="Wallet address to X-ray"
            autoCapitalize="none"
            autoCorrect={false}
            className="min-h-14 flex-1 text-base text-foreground"
            onChangeText={(v) => {
              setInput(v)
              if (error) setError(null)
            }}
            onSubmitEditing={() => submit()}
            placeholder="Paste any wallet address"
            placeholderTextColor={mutedColor}
            returnKeyType="search"
            style={input ? MONO : undefined}
            value={input}
          />
          <Pressable
            accessibilityLabel="Paste from clipboard"
            accessibilityRole="button"
            className="h-11 w-11 items-center justify-center rounded-full bg-surface-secondary"
            onPress={async () => {
              const text = (await Clipboard.getStringAsync()).trim()
              if (!text) return setError('Your clipboard is empty. Copy a wallet address first.')
              setInput(text)
              submit(text)
            }}
          >
            <Ionicons color={tintColor} name="clipboard-outline" size={20} />
          </Pressable>
        </View>
        {error ? (
          <Text accessibilityLiveRegion="polite" className="text-sm text-fail">
            {error}
          </Text>
        ) : null}
        <ActionButton disabled={!input.trim()} icon="scan-circle" label="X-ray this address" onPress={() => submit()} tone="brand" />
      </View>

      {recent.length ? (
        <View className="gap-2">
          <Text className="text-sm font-semibold text-muted">Looked at recently</Text>
          <View className="overflow-hidden rounded-3xl bg-background">
            {recent.map((a, index) => (
              <WalletRow address={a} first={index === 0} hint="Tap to X-ray again" key={a} label="Wallet" onPress={() => go(a)} />
            ))}
          </View>
        </View>
      ) : null}
    </Sheet>
  )
}
