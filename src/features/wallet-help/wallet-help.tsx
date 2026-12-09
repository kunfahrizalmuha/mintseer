import Ionicons from '@expo/vector-icons/Ionicons'
import { type Href, useRouter } from 'expo-router'
import { useSyncExternalStore } from 'react'
import { Linking, View } from 'react-native'

import { logEvent } from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ActionButton } from '@/features/shell/ui/action-button'
import { PressableScale } from '@/features/shell/ui/motion'
import { Sheet } from '@/features/shell/ui/sheet'
import { Text } from '@/features/shell/ui/text'
import { TokenLogo } from '@/features/shell/ui/token-logo'

// Shown when someone tries to connect and the phone has no Solana wallet app (any Android phone that is not a
// Seeker starts that way). It explains what a wallet is, offers three to install, and how to create one.

const WALLETS = [
  { domain: 'phantom.com', name: 'Phantom', note: 'The most used Solana wallet', pkg: 'app.phantom' },
  { domain: 'solflare.com', name: 'Solflare', note: 'Solana wallet with staking', pkg: 'com.solflare.mobile' },
  { domain: 'backpack.app', name: 'Backpack', note: 'Wallet and exchange in one app', pkg: 'app.backpack.mobile' },
]

const STEPS = [
  'Install one of the wallet apps and open it.',
  'Tap "Create a new wallet". Write the recovery phrase on paper and keep it private. Nobody, Mintseer included, should ever ask for it.',
  'Come back to Mintseer and tap Connect. Your wallet asks you to approve, and you are in.',
]

let open = false
let retry: (() => void) | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function showWalletHelp(onRetry?: () => void) {
  open = true
  retry = onRetry ?? null
  logEvent('wallet', 'No wallet app found', 'Showed how to get one')
  emit()
}

function hide() {
  open = false
  emit()
}

export function isNoWalletError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code
  const message = error instanceof Error ? error.message : String(error)
  return (
    code === 'ERROR_WALLET_NOT_FOUND' ||
    /wallet.?not.?found|no installed wallet|found no installed|no wallet app|no activity found/i.test(message)
  )
}

// Wraps a wallet connect call: with no wallet app on the phone, the help sheet opens and the caller gets a plain
// error to show.
export async function connectWallet<T>(connect: () => Promise<T>, onRetry?: () => void): Promise<T> {
  try {
    return await connect()
  } catch (error) {
    if (isNoWalletError(error)) {
      showWalletHelp(onRetry)
      throw new Error('No wallet app on this phone yet. Install one, create your wallet, then connect.')
    }
    throw error
  }
}

// For catch blocks around signing and disconnecting: opens the help sheet when the cause is a missing wallet app.
export function helpIfNoWallet(error: unknown): boolean {
  if (!isNoWalletError(error)) return false
  if (!open) showWalletHelp()
  return true
}

function openStore(pkg: string) {
  void Linking.openURL(`market://details?id=${pkg}`).catch(() =>
    Linking.openURL(`https://play.google.com/store/apps/details?id=${pkg}`).catch(() => undefined),
  )
}

export function WalletHelpSheet() {
  const router = useRouter()
  const { tintColor } = useTheme()
  const visible = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => open,
  )
  return (
    <Sheet
      onClose={hide}
      open={visible}
      subtitle="A wallet app holds your keys and approves every action. Mintseer works with it and never sees your keys."
      title="First, get a wallet app"
    >
      <View className="overflow-hidden rounded-3xl bg-background">
        {WALLETS.map((w, index) => (
          <View className={`min-h-16 flex-row items-center gap-3 px-4 py-3 ${index ? 'border-t border-border' : ''}`} key={w.pkg}>
            <TokenLogo
              shape="rounded"
              size={44}
              symbol={w.name}
              uri={`https://www.google.com/s2/favicons?domain=${w.domain}&sz=128`}
            />
            <View className="flex-1 gap-0.5">
              <Text className="text-base font-semibold text-foreground">{w.name}</Text>
              <Text className="text-sm text-muted">{w.note}</Text>
            </View>
            <PressableScale
              accessibilityLabel={`Install ${w.name} from Google Play`}
              accessibilityRole="button"
              className="min-h-11 flex-row items-center gap-1.5 rounded-full bg-brand px-4"
              onPress={() => openStore(w.pkg)}
            >
              <Ionicons color="#FFFFFF" name="download-outline" size={16} />
              <Text className="text-sm font-semibold text-white">Install</Text>
            </PressableScale>
          </View>
        ))}
      </View>

      <View className="gap-3">
        <Text className="text-base font-semibold text-foreground">Create your wallet in 3 steps</Text>
        {STEPS.map((step, index) => (
          <View className="flex-row gap-3" key={step}>
            <View className="h-7 w-7 items-center justify-center rounded-full bg-brand/15">
              <Text className="text-sm font-bold text-brand">{index + 1}</Text>
            </View>
            <Text className="flex-1 text-sm leading-5 text-muted">{step}</Text>
          </View>
        ))}
      </View>

      <View className="flex-row items-center gap-3 rounded-2xl bg-background p-3">
        <Ionicons color={tintColor} name="phone-portrait-outline" size={20} />
        <Text className="flex-1 text-sm leading-5 text-muted">
          On a Solana Seeker the built-in Seed Vault wallet is already there. Set it up in the phone&apos;s settings.
        </Text>
      </View>

      <View className="gap-3">
        <ActionButton
          icon="checkmark-circle"
          label="I have a wallet now"
          onPress={() => {
            hide()
            retry?.()
          }}
        />
        <ActionButton
          iconRight="arrow-forward"
          label="Just follow a wallet address"
          onPress={() => {
            hide()
            router.push('/wallet/profiles' as Href)
          }}
          size="md"
          tone="outline"
        />
      </View>
    </Sheet>
  )
}
