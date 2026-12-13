import Ionicons from '@expo/vector-icons/Ionicons'
import Constants from 'expo-constants'
import * as LocalAuthentication from 'expo-local-authentication'
import { type Href, useRouter } from 'expo-router'
import { Skeleton } from 'heroui-native/skeleton'
import { Switch } from 'heroui-native/switch'
import { Fragment, type ReactNode, useEffect, useState } from 'react'
import { Alert, AppState, Linking, Pressable, ScrollView, View } from 'react-native'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { clearRecentScans } from '@/features/scan/data-access/recent-scans'
import { newTab } from '@/features/browser/data-access/browser-store'
import { formatAge, shortAddress } from '@/features/scan/util/format'
import { openLink, ScanUiDivider } from '@/features/scan/ui/scan-ui-section'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiThemeSwitcher } from '@/features/shell/ui/shell-ui-theme-switcher'
import { LINK_MODE_LABEL } from '@/features/shell/data-access/open-link'
import { openTour } from '@/features/tour/tour'
import { requestAlertPermission, setDailyDigest } from '@/features/watch/data-access/alerts'
import { ActionButton } from '@/features/shell/ui/action-button'
import { TokenLogo } from '@/features/shell/ui/token-logo'
import { isNewer, RELEASES_URL, useLatestRelease } from '@/features/update/app-update'
import { saveWatchlist } from '@/features/watch/data-access/watchlist-store'

import {
  clearAllAppData,
  clearLog,
  forgetConnectedApp,
  logEvent,
  type LogKind,
  updateSettings,
  useActivityLog,
  useConnectedApps,
  useProfiles,
  useSettings,
} from './data-access/app-store'
import { useCurrencies } from './data-access/currencies'
import { IconButton } from '@/features/shell/ui/icon-button'
import { Text, TextInput } from '@/features/shell/ui/text'

type IconName = React.ComponentProps<typeof Ionicons>['name']

function Row({
  detail,
  href,
  icon,
  label,
  onPress,
  right,
}: {
  icon: IconName
  label: string
  detail?: string
  href?: Href
  onPress?: () => void
  right?: ReactNode
}) {
  const router = useRouter()
  const { mutedColor, tintColor } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      android_ripple={{ color: '#80808033' }}
      className="min-h-14 flex-row items-center gap-3 px-4 py-3"
      onPress={onPress ?? (href ? () => router.push(href) : undefined)}
    >
      <Ionicons color={tintColor} name={icon} size={22} />
      <View className="flex-1">
        <Text className="text-base text-foreground">{label}</Text>
        {detail ? (
          <Text className="text-xs text-muted" numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {right ?? (href ? <Ionicons color={mutedColor} name="chevron-forward" size={18} /> : null)}
    </Pressable>
  )
}

function Group({ children, title }: { title: string; children: ReactNode }) {
  const items = Array.isArray(children) ? children.filter(Boolean) : [children]
  return (
    <View className="gap-2">
      <Text className="px-1 text-sm font-semibold text-muted">{title}</Text>
      <View className="rounded-3xl bg-surface">
        {items.map((child, index) => (
          <Fragment key={index}>
            {index > 0 ? <ScanUiDivider /> : null}
            {child}
          </Fragment>
        ))}
      </View>
    </View>
  )
}

// Asks the Mintseer server for the newest version and offers the download when there is one.
function UpdateRow() {
  const latest = useLatestRelease()
  const newer = isNewer(latest.data)
  const detail = latest.isFetching
    ? 'Checking...'
    : latest.isError
      ? 'Could not check right now. Tap to try again.'
      : newer
        ? `Version ${latest.data!.version} is ready. Tap to download.`
        : 'You have the newest version.'
  return (
    <Row
      detail={detail}
      icon={newer ? 'download-outline' : 'refresh-circle-outline'}
      label={newer ? 'Update available' : 'Check for updates'}
      onPress={() => {
        if (newer) void Linking.openURL(latest.data!.url).catch(() => undefined)
        else void latest.refetch()
      }}
    />
  )
}

// The network in plain words: real money on mainnet, free test coins elsewhere.
function networkNote(id: string, label?: string): string {
  if (id === 'solana:mainnet') return 'Mainnet, real SOL and tokens'
  if (id === 'solana:devnet' || id === 'solana:testnet') return `${label ?? 'Test network'}, free test SOL for developers`
  return label ?? id
}

export function SettingsHome() {
  const settings = useSettings()
  const apps = useConnectedApps()
  const log = useActivityLog()
  const { items } = useProfiles()
  const { cluster } = useAppCluster()
  const version = Constants.expoConfig?.version ?? '0.1.0'

  return (
    <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-6 px-4 pt-4 pb-10">
      <Group title="Wallets">
        <Row
          detail={`${items.length} wallet${items.length === 1 ? '' : 's'}`}
          href={'/settings/wallets' as Href}
          icon="wallet-outline"
          label="Manage wallets"
        />
        <Row
          detail={`${apps.length} site${apps.length === 1 ? '' : 's'}`}
          href={'/settings/connected-apps' as Href}
          icon="link-outline"
          label="Connected apps"
        />
      </Group>
      <Group title="Preferences">
        <Row
          detail={settings.currency.toUpperCase()}
          href={'/settings/currency' as Href}
          icon="cash-outline"
          label="Display currency"
        />
        <Row
          detail={networkNote(cluster.id, cluster.label)}
          href={'/settings/cluster' as Href}
          icon="server-outline"
          label="Network"
        />
        <Row
          detail={LINK_MODE_LABEL[settings.linkOpen ?? 'ask']}
          icon="open-outline"
          label="Open links with"
          onPress={() =>
            Alert.alert('Open links with', 'Websites from token reports and news. Social media always opens in its own app.', [
              { onPress: () => updateSettings({ linkOpen: 'ask' }), text: LINK_MODE_LABEL.ask },
              { onPress: () => updateSettings({ linkOpen: 'phone' }), text: LINK_MODE_LABEL.phone },
              { onPress: () => updateSettings({ linkOpen: 'mintseer' }), text: LINK_MODE_LABEL.mintseer },
            ])
          }
        />
        <Row
          detail={`Price ${settings.alertPricePct}% · pool money ${settings.alertLiquidityPct}%`}
          href={'/settings/alerts' as Href}
          icon="notifications-outline"
          label="Alerts"
        />
      </Group>
      <ShellUiThemeSwitcher />
      <Group title="Security and privacy">
        <Row
          detail={settings.appLock ? 'App lock on' : 'App lock off'}
          href={'/settings/security' as Href}
          icon="shield-checkmark-outline"
          label="Security and privacy"
        />
        <Row
          detail={`${log.length} entries`}
          href={'/settings/activity' as Href}
          icon="list-outline"
          label="Activity log"
        />
      </Group>
      <Group title="About">
        <Row detail="A short tour with screen recordings" icon="help-circle-outline" label="How to use Mintseer" onPress={openTour} />
        <Row
          detail="See what is new in this version"
          icon="information-circle-outline"
          label={`Mintseer ${version}`}
          onPress={() => openLink(`${RELEASES_URL}/tag/v${version}`)}
        />
        <UpdateRow />
        <Row
          detail="Prices, pools, holders, news and RWA"
          icon="stats-chart-outline"
          label="Data provided by CoinGecko"
          onPress={() => openLink('https://www.coingecko.com/en/api')}
        />
        <Row
          detail="Swap routes and quotes"
          icon="git-compare-outline"
          label="Swaps by Jupiter"
          onPress={() => openLink('https://jup.ag')}
        />
        <Row
          detail="Sign a test message with your wallet. For developers."
          href={'/tools/wallet-actions' as Href}
          icon="construct-outline"
          label="Developer tools"
        />
      </Group>
    </ScrollView>
  )
}

export function CurrencyScreen() {
  const router = useRouter()
  const settings = useSettings()
  const currencies = useCurrencies()
  const { mutedColor, tintColor } = useTheme()
  const [query, setQuery] = useState('')
  const list = (currencies.data ?? []).filter(
    (c) => !query || c.code.includes(query.toLowerCase()) || c.name.toLowerCase().includes(query.toLowerCase()),
  )
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-4 px-4 pt-4 pb-10"
      keyboardShouldPersistTaps="handled"
    >
      <TextInput
        accessibilityLabel="Search currencies"
        className="min-h-12 rounded-full bg-surface px-4 text-base text-foreground"
        onChangeText={setQuery}
        placeholder="Search, for example IDR or euro"
        placeholderTextColor={mutedColor}
        value={query}
      />
      {currencies.isPending ? (
        <View className="gap-3">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton className="h-12 w-full rounded-md" key={i} />
          ))}
        </View>
      ) : (
        <View className="rounded-3xl bg-surface">
          {list.map((c, index) => (
            <Fragment key={c.code}>
              {index > 0 ? <ScanUiDivider /> : null}
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: c.code === settings.currency }}
                className="min-h-14 flex-row items-center gap-3 px-4 py-3"
                onPress={() => {
                  updateSettings({ currency: c.code, currencyPerUsd: c.perUsd })
                  logEvent('settings', 'Display currency changed', c.code.toUpperCase())
                  router.back()
                }}
              >
                <Text className="w-14 text-base font-semibold text-foreground">
                  {c.code.toUpperCase()}
                </Text>
                <Text className="flex-1 text-base text-muted">{c.name}</Text>
                {c.code === settings.currency ? <Ionicons color={tintColor} name="checkmark" size={22} /> : null}
              </Pressable>
            </Fragment>
          ))}
        </View>
      )}
      <Text className="text-xs text-muted">
        Exchange rates provided by CoinGecko. Prices are converted from USD.
      </Text>
    </ScrollView>
  )
}

export function SecurityScreen() {
  const settings = useSettings()
  const [note, setNote] = useState<string | null>(null)

  const toggleLock = async (next: boolean) => {
    if (next) {
      const hasHardware = await LocalAuthentication.hasHardwareAsync()
      const enrolled = await LocalAuthentication.isEnrolledAsync()
      if (!hasHardware || !enrolled) {
        setNote('Set up a fingerprint, face or screen lock in Android settings first.')
        return
      }
      const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Turn on Mintseer app lock' })
      if (!result.success) return setNote('App lock stays off.')
    }
    updateSettings({ appLock: next })
    logEvent('settings', next ? 'App lock turned on' : 'App lock turned off')
    setNote(next ? 'Mintseer now asks for your fingerprint, face or screen lock when it opens.' : null)
  }

  return (
    <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-6 px-4 pt-4 pb-10">
      <Group title="Security">
        <Row
          detail="Unlock with fingerprint, face or screen lock"
          icon="finger-print-outline"
          label="App lock"
          right={<Switch isSelected={settings.appLock} onSelectedChange={(v) => void toggleLock(v)} />}
        />
        <Row
          detail="Show •••• instead of amounts"
          icon="eye-off-outline"
          label="Hide balances"
          right={
            <Switch isSelected={settings.hideBalances} onSelectedChange={(v) => updateSettings({ hideBalances: v })} />
          }
        />
      </Group>
      <View className="gap-2 rounded-3xl bg-surface p-4">
        <Text className="text-base font-semibold text-foreground">
          Your keys never touch Mintseer
        </Text>
        <Text className="text-sm leading-5 text-muted">
          Private keys and recovery phrases stay in your wallet app or the Seeker Seed Vault. Mintseer asks your wallet
          to sign each transaction through Mobile Wallet Adapter, and you approve every one. To export a key or phrase,
          use your wallet app.
        </Text>
      </View>
      <Group title="Privacy">
        <Row
          detail="Watchlist, recent checks, wallets, connected apps, log"
          icon="trash-outline"
          label="Erase all Mintseer data"
          onPress={() =>
            Alert.alert(
              'Erase all data?',
              'This removes everything Mintseer saved on this phone. Your wallets and funds are not affected.',
              [
                { style: 'cancel', text: 'Cancel' },
                {
                  onPress: () => {
                    clearAllAppData()
                    clearRecentScans()
                    saveWatchlist([])
                    setNote('All Mintseer data on this phone was erased.')
                  },
                  style: 'destructive',
                  text: 'Erase',
                },
              ],
            )
          }
        />
      </Group>
      {note ? (
        <Text accessibilityLiveRegion="polite" className="text-sm leading-5 text-muted">
          {note}
        </Text>
      ) : null}
      <Text className="text-xs leading-5 text-muted">
        Mintseer sends token addresses to its own server to fetch CoinGecko and Jupiter data. It does not collect your
        name, contacts or location, and nothing is sold or shared.
      </Text>
    </ScrollView>
  )
}

function AlertOption({
  field,
  label,
  options,
  settings,
}: {
  field: 'alertPricePct' | 'alertLiquidityPct'
  label: string
  options: number[]
  settings: ReturnType<typeof useSettings>
}) {
  return (
    <View className="gap-2">
      <Text className="text-sm font-medium text-foreground">{label}</Text>
      <View className="flex-row gap-2">
        {options.map((o) => (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: settings[field] === o }}
            className={`min-h-11 flex-1 items-center justify-center rounded-md border ${settings[field] === o ? 'border-accent bg-accent' : 'border-border'}`}
            key={o}
            onPress={() => updateSettings({ [field]: o })}
          >
            <Text
              className={`text-sm font-medium ${settings[field] === o ? 'text-accent-foreground' : 'text-foreground'}`}
            >
              {o}%
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

export function AlertsScreen() {
  const settings = useSettings()
  return (
    <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-6 px-4 pt-4 pb-10">
      <AlertOption
        field="alertPricePct"
        label="Alert when the price moves by"
        options={[5, 10, 20, 50]}
        settings={settings}
      />
      <AlertOption
        field="alertLiquidityPct"
        label="Alert when pool money drops by"
        options={[10, 25, 50]}
        settings={settings}
      />
      <Text className="text-sm leading-5 text-muted">
        You are always alerted when someone switches minting or freezing back on for a token you watch.
      </Text>
      <Group title="Daily">
        <Row
          detail="A 9:00 reminder that opens your watchlist"
          icon="sunny-outline"
          label="Morning summary"
          right={
            <Switch
              isSelected={settings.dailyDigest}
              onSelectedChange={(v) => {
                updateSettings({ dailyDigest: v })
                void (v ? requestAlertPermission(true).then(() => setDailyDigest(true)) : setDailyDigest(false))
                logEvent('settings', v ? 'Morning summary turned on' : 'Morning summary turned off')
              }}
            />
          }
        />
      </Group>
    </ScrollView>
  )
}

export function ConnectedAppsScreen() {
  const apps = useConnectedApps()
  const router = useRouter()
  const { items, active } = useProfiles()
  const { isLight, mutedColor, tintColor } = useTheme()
  const red = isLight ? '#B91C1C' : '#F87171'
  const host = (origin: string) => origin.replace(/^https?:\/\//, '').replace(/^www\./, '')
  const open = (origin: string) => {
    newTab(origin)
    router.navigate('/browser' as Href)
  }
  const disconnect = (origin: string, name: string) =>
    Alert.alert(`Disconnect ${host(origin)}?`, 'The site has to ask again before it sees your wallet or requests a signature.', [
      { style: 'cancel', text: 'Keep' },
      {
        onPress: () => {
          forgetConnectedApp(origin)
          logEvent('browser', 'Disconnected wallet from site', name)
        },
        style: 'destructive',
        text: 'Disconnect',
      },
    ])
  return (
    <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-4 px-4 pt-4 pb-10">
      <Text className="text-sm leading-5 text-muted">
        Sites you connected from the Mintseer browser, and the wallet each one sees. Tap a site to open it. A
        disconnected site has to ask again.
      </Text>
      {apps.length ? (
        <View className="rounded-3xl bg-surface">
          {apps.map((a, index) => {
            const profile = items.find((p) => p.address === a.wallet)
            const walletLine = a.wallet
              ? `${profile?.label ?? 'Wallet'} · ${shortAddress(a.wallet)}${a.wallet === active ? ' · in use now' : ''}`
              : 'Wallet not recorded. Reconnect on the site to see it here.'
            return (
              <Fragment key={a.origin}>
                {index > 0 ? <ScanUiDivider /> : null}
                <Pressable
                  accessibilityHint="Opens the site in the Mintseer browser"
                  accessibilityLabel={`${a.name}, connected with ${walletLine}`}
                  accessibilityRole="button"
                  android_ripple={{ color: '#80808026' }}
                  className="gap-3 px-4 py-3.5"
                  onPress={() => open(a.origin)}
                >
                  <View className="flex-row items-center gap-3">
                    <TokenLogo
                      shape="rounded"
                      size={44}
                      symbol={a.name}
                      uri={`https://www.google.com/s2/favicons?domain=${host(a.origin)}&sz=128`}
                    />
                    <View className="flex-1 gap-0.5">
                      <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
                        {a.name}
                      </Text>
                      <Text className="text-xs text-muted" numberOfLines={1}>
                        {host(a.origin)} · last used {formatAge(new Date(a.lastSeen).toISOString())} ago
                      </Text>
                    </View>
                    <Ionicons color={mutedColor} name="open-outline" size={18} />
                  </View>
                  <View className="flex-row items-center gap-2">
                    <View className="min-h-9 flex-1 flex-row items-center gap-2 rounded-full bg-background px-3">
                      <Ionicons color={a.wallet ? tintColor : mutedColor} name="wallet-outline" size={16} />
                      <Text className={`flex-1 text-xs font-medium ${a.wallet ? 'text-foreground' : 'text-muted'}`} numberOfLines={1}>
                        {walletLine}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityLabel={`Disconnect ${host(a.origin)}`}
                      accessibilityRole="button"
                      className="min-h-11 flex-row items-center gap-1.5 rounded-full bg-fail/10 px-3.5"
                      onPress={() => disconnect(a.origin, a.name)}
                    >
                      <Ionicons color={red} name="unlink-outline" size={16} />
                      <Text className="text-xs font-semibold text-fail">Disconnect</Text>
                    </Pressable>
                  </View>
                </Pressable>
              </Fragment>
            )
          })}
        </View>
      ) : (
        <View className="items-center gap-3 rounded-3xl bg-surface px-5 py-8">
          <Ionicons color={mutedColor} name="link-outline" size={32} />
          <Text className="text-center text-base text-muted">No connected sites yet.</Text>
          <ActionButton icon="globe-outline" label="Open the browser" onPress={() => router.navigate('/browser' as Href)} size="md" tone="brand" />
        </View>
      )}
      {apps.length > 1 ? (
        <ActionButton
          icon="unlink-outline"
          label="Disconnect all sites"
          onPress={() =>
            Alert.alert('Disconnect every site?', 'Each site has to ask again before it sees your wallet.', [
              { style: 'cancel', text: 'Keep' },
              { onPress: () => apps.forEach((a) => forgetConnectedApp(a.origin)), style: 'destructive', text: 'Disconnect all' },
            ])
          }
          size="md"
          tone="danger"
        />
      ) : null}
    </ScrollView>
  )
}

const KIND_ICON: Record<LogKind, IconName> = {
  alert: 'notifications-outline',
  app: 'sparkles-outline',
  browser: 'globe-outline',
  error: 'warning-outline',
  scan: 'scan-outline',
  settings: 'settings-outline',
  trade: 'swap-horizontal-outline',
  transfer: 'paper-plane-outline',
  wallet: 'wallet-outline',
  watch: 'eye-outline',
}

export function ActivityScreen() {
  const log = useActivityLog()
  const { mutedColor } = useTheme()
  return (
    <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-4 px-4 pt-4 pb-10">
      <Text className="text-sm leading-5 text-muted">
        Everything Mintseer did on this phone, newest first. Stored only on this phone.
      </Text>
      {log.length ? (
        <>
          <View className="rounded-3xl bg-surface">
            {log.map((e, index) => (
              <Fragment key={e.id}>
                {index > 0 ? <ScanUiDivider /> : null}
                <View className="min-h-14 flex-row gap-3 px-4 py-3">
                  <Ionicons color={e.kind === 'error' ? '#B91C1C' : mutedColor} name={KIND_ICON[e.kind]} size={20} />
                  <View className="flex-1">
                    <Text className="text-sm font-medium text-foreground">{e.title}</Text>
                    {e.detail ? (
                      <Text className="text-xs text-muted">{e.detail}</Text>
                    ) : null}
                    <Text className="text-xs text-muted">{new Date(e.at).toLocaleString('en-US')}</Text>
                  </View>
                </View>
              </Fragment>
            ))}
          </View>
          <IconButton onPress={clearLog} variant="secondary" icon="trash-outline" label="Clear activity log" />
        </>
      ) : (
        <Text className="text-base text-muted">Nothing logged yet.</Text>
      )}
    </ScrollView>
  )
}

// Covers the app until the user unlocks it, when app lock is on.
export function AppLockGate() {
  const settings = useSettings()
  const { tintColor } = useTheme()
  const [locked, setLocked] = useState(settings.appLock)

  const unlock = async () => {
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock Mintseer' })
    if (result.success) setLocked(false)
  }

  // Lock when the app leaves the screen; ask for biometrics as soon as it comes back.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (!settings.appLock) return
      if (state === 'background') setLocked(true)
      if (state === 'active') {
        void LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock Mintseer' }).then(
          (r) => r.success && setLocked(false),
        )
      }
    })
    return () => sub.remove()
  }, [settings.appLock])

  if (!locked || !settings.appLock) return null
  return (
    <View
      className="absolute inset-0 items-center justify-center gap-6 bg-background px-8"
      style={{ zIndex: 100 }}
    >
      <Ionicons color={tintColor} name="lock-closed" size={48} />
      <Text className="text-center text-[23px] font-semibold text-foreground">
        Mintseer is locked
      </Text>
      <IconButton onPress={() => void unlock()} size="lg" icon="lock-open-outline" label="Unlock" />
    </View>
  )
}
