import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { useRouter } from 'expo-router'
import { Skeleton } from 'heroui-native/skeleton'
import { type ComponentProps, Fragment, useState } from 'react'
import { Alert, Pressable, View } from 'react-native'
import { requestPinWidget } from 'react-native-android-widget'

import { formatAge, formatUsd, shortAddress } from '@/features/scan/util/format'
import { parseScanInput } from '@/features/scan/util/parse-scan-input'
import { ScanUiDivider } from '@/features/scan/ui/scan-ui-section'
import { MONO, NUMERIC } from '@/features/scan/ui/scan-ui-tokens'
import { logEvent } from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ActionButton, ChoiceChip } from '@/features/shell/ui/action-button'
import { PressableScale } from '@/features/shell/ui/motion'
import { Sheet } from '@/features/shell/ui/sheet'
import { Text, TextInput } from '@/features/shell/ui/text'
import { TokenLogo } from '@/features/shell/ui/token-logo'
import { requestAlertPermission } from '@/features/watch/data-access/alerts'
import { registerWatchCheck } from '@/features/watch/data-access/background-check'
import { updateWatchlistWidget } from '@/features/watch/widget/widget-task-handler'

import { refreshTraders } from './data-access/refresh-traders'
import { fetchTopTraders } from './data-access/top-traders'
import { followTrader, MAX_TRADERS, type TraderItem, unfollowTrader, updateTrader, useTraders } from './data-access/traders-store'

type IconName = ComponentProps<typeof Ionicons>['name']

const SIZES = [
  { label: 'Any size', value: 0 },
  { label: '$100+', value: 100 },
  { label: '$1,000+', value: 1000 },
  { label: '$10,000+', value: 10000 },
]
const KINDS: { value: TraderItem['kinds']; label: string; icon: IconName }[] = [
  { icon: 'swap-vertical', label: 'Buys and sells', value: 'both' },
  { icon: 'arrow-down-circle-outline', label: 'Buys only', value: 'buy' },
  { icon: 'arrow-up-circle-outline', label: 'Sells only', value: 'sell' },
]

function Chip({ active, danger, icon, label, onPress }: { icon: IconName; label: string; onPress: () => void; active?: boolean; danger?: boolean }) {
  const { isLight, mutedColor, tintColor } = useTheme()
  const red = isLight ? '#B91C1C' : '#F87171'
  return (
    <PressableScale
      accessibilityRole="button"
      className={`min-h-11 flex-row items-center gap-1.5 rounded-full px-3.5 ${active ? 'bg-brand/15' : danger ? 'bg-fail/10' : 'bg-surface-secondary'}`}
      onPress={onPress}
    >
      <Ionicons color={active ? tintColor : danger ? red : mutedColor} name={icon} size={16} />
      <Text className={`text-xs font-semibold ${active ? 'text-brand' : danger ? 'text-fail' : 'text-foreground'}`}>{label}</Text>
    </PressableScale>
  )
}

function TraderSettings({ onClose, trader }: { trader: TraderItem; onClose: () => void }) {
  const { mutedColor } = useTheme()
  const [label, setLabel] = useState(trader.label)
  const [alerts, setAlerts] = useState(trader.alerts)
  const [minUsd, setMinUsd] = useState(trader.minUsd)
  const [kinds, setKinds] = useState(trader.kinds)
  return (
    <Sheet onClose={onClose} open subtitle={shortAddress(trader.address)} title="Trader alerts">
      <View className="gap-2">
        <Text className="text-base font-semibold text-foreground">Name</Text>
        <TextInput
          accessibilityLabel="Name for this trader"
          className="min-h-13 rounded-2xl bg-background px-4 text-base text-foreground"
          maxLength={24}
          onChangeText={setLabel}
          placeholder="For example: Whale 1"
          placeholderTextColor={mutedColor}
          value={label}
        />
      </View>
      <View className="gap-3">
        <Text className="text-base font-semibold text-foreground">Alert me</Text>
        <View className="flex-row flex-wrap gap-2">
          <ChoiceChip active={alerts} icon="notifications" label="On" onPress={() => setAlerts(true)} />
          <ChoiceChip active={!alerts} icon="notifications-off-outline" label="Off" onPress={() => setAlerts(false)} />
        </View>
      </View>
      <View className="gap-3">
        <Text className="text-base font-semibold text-foreground">Which trades</Text>
        <View className="flex-row flex-wrap gap-2">
          {KINDS.map((k) => (
            <ChoiceChip active={kinds === k.value} icon={k.icon} key={k.value} label={k.label} onPress={() => setKinds(k.value)} />
          ))}
        </View>
        <View className="flex-row flex-wrap gap-2">
          {SIZES.map((s) => (
            <ChoiceChip active={minUsd === s.value} key={s.value} label={s.label} onPress={() => setMinUsd(s.value)} />
          ))}
        </View>
        <Text className="text-xs leading-4 text-muted">
          Android checks about every 15 minutes or later, so an alert can arrive a while after the trade.
        </Text>
      </View>
      <ActionButton
        icon="checkmark-circle"
        label="Save"
        onPress={() => {
          updateTrader(trader.address, { alerts, kinds, label: label.trim() || trader.label, minUsd })
          logEvent('watch', `Trader alerts set for ${label.trim() || trader.label}`)
          onClose()
        }}
      />
    </Sheet>
  )
}

function TraderCard({ trader }: { trader: TraderItem }) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const xray = () => router.push({ params: { address: trader.address }, pathname: '/wallet-xray/[address]' })
  return (
    <View className="gap-3 rounded-3xl bg-surface p-4">
      <Pressable accessibilityHint="Opens the wallet X-ray" accessibilityRole="button" className="flex-row items-center gap-3" onPress={xray}>
        <View className="h-11 w-11 items-center justify-center rounded-full bg-brand/15">
          <Text className="text-base font-bold text-brand">{trader.label.slice(0, 1).toUpperCase()}</Text>
        </View>
        <View className="flex-1 gap-0.5">
          <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
            {trader.label}
          </Text>
          <Text className="text-xs text-muted" numberOfLines={1}>
            <Text className="text-xs text-muted" style={MONO}>
              {shortAddress(trader.address)}
            </Text>
            {trader.alerts
              ? `, alerts on ${trader.kinds === 'both' ? 'trades' : `${trader.kinds}s`}${trader.minUsd ? ` of ${formatUsd(trader.minUsd)} or more` : ''}`
              : ', alerts off'}
          </Text>
        </View>
      </Pressable>

      {trader.recent.length ? (
        <View className="overflow-hidden rounded-2xl bg-background">
          {trader.recent.slice(0, 3).map((trade, index) => (
            <Fragment key={trade.tx}>
              {index > 0 ? <ScanUiDivider /> : null}
              <View className="min-h-14 flex-row items-center gap-3 px-3 py-2">
                <TokenLogo mint={trade.mint} size={32} symbol={trade.symbol} />
                <Pressable
                  accessibilityHint="Opens the token check"
                  accessibilityRole="button"
                  className="flex-1"
                  onPress={() => router.push({ params: { mint: trade.mint }, pathname: '/token/[mint]' })}
                >
                  <Text className={`text-sm font-semibold ${trade.kind === 'buy' ? 'text-pass' : 'text-fail'}`} numberOfLines={1}>
                    {trade.kind === 'buy' ? 'Bought' : 'Sold'} {trade.symbol}
                  </Text>
                  <Text className="text-xs text-muted" style={NUMERIC}>
                    {formatUsd(trade.usd)}, {formatAge(new Date(trade.at).toISOString())} ago
                  </Text>
                </Pressable>
                <PressableScale
                  accessibilityLabel={`Copy this trade: ${trade.kind} ${trade.symbol}`}
                  accessibilityRole="button"
                  className="min-h-10 flex-row items-center gap-1.5 rounded-full bg-accent px-3.5"
                  onPress={() => router.push({ params: { mint: trade.mint, side: trade.kind }, pathname: '/trade/[mint]' })}
                >
                  <Ionicons color="#0B0C0F" name="copy-outline" size={14} />
                  <Text className="text-xs font-semibold text-accent-foreground">Copy</Text>
                </PressableScale>
              </View>
            </Fragment>
          ))}
        </View>
      ) : (
        <Text className="text-sm text-muted">
          {trader.lastTradeAt === undefined ? 'Trades show up after the first check.' : 'No recent swaps found for this wallet.'}
        </Text>
      )}

      <View className="flex-row flex-wrap gap-2">
        <Chip active={trader.alerts} icon={trader.alerts ? 'notifications' : 'notifications-off-outline'} label="Alerts" onPress={() => setEditing(true)} />
        <Chip icon="scan-circle-outline" label="X-ray" onPress={xray} />
        <Chip
          danger
          icon="trash-outline"
          label="Unfollow"
          onPress={() =>
            Alert.alert(`Stop following ${trader.label}?`, 'You get no more alerts for this wallet.', [
              { style: 'cancel', text: 'Keep' },
              {
                onPress: () => {
                  unfollowTrader(trader.address)
                  void updateWatchlistWidget()
                  logEvent('watch', `Stopped following ${trader.label}`)
                },
                style: 'destructive',
                text: 'Unfollow',
              },
            ])
          }
        />
      </View>
      {editing ? <TraderSettings onClose={() => setEditing(false)} trader={trader} /> : null}
    </View>
  )
}

// Copy trading, the safe way: follow wallets, get an alert when they trade, and open the same token to trade. Each
// copy is a normal swap that the user's own wallet approves.
export function CopyFeature() {
  const router = useRouter()
  const { mutedColor, tintColor } = useTheme()
  const traders = useTraders()
  const [input, setInput] = useState('')
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null)
  const [busy, setBusy] = useState(false)
  const top = useQuery({ queryFn: fetchTopTraders, queryKey: ['top-traders'], staleTime: 5 * 60_000 })

  const check = async (notify: boolean) => {
    setBusy(true)
    try {
      const { alerts } = await refreshTraders({ notify })
      await updateWatchlistWidget()
      if (notify) setNote({ text: alerts ? `${alerts} alert${alerts === 1 ? '' : 's'} sent.` : 'Checked just now. No new trades.', tone: 'ok' })
    } catch {
      setNote({ text: 'Could not check right now. Try again in a moment.', tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const follow = async (address: string, label?: string) => {
    const result = followTrader(address, label ?? `Trader ${shortAddress(address)}`)
    if (result === 'exists') return setNote({ text: 'You already follow this wallet.', tone: 'error' })
    if (result === 'full') return setNote({ text: `You can follow up to ${MAX_TRADERS} traders. Unfollow one first.`, tone: 'error' })
    logEvent('watch', 'Following a trader', shortAddress(address))
    setNote({ text: `Following ${shortAddress(address)}. You get an alert when it trades.`, tone: 'ok' })
    void requestAlertPermission().catch(() => false)
    void registerWatchCheck().catch(() => false)
    await check(false)
  }

  const add = (value = input) => {
    const parsed = parseScanInput(value)
    if (!parsed.ok) return setNote({ text: 'That is not a Solana wallet address.', tone: 'error' })
    setInput('')
    void follow(parsed.mint)
  }

  const addWidget = async () => {
    if (!traders.length) return setNote({ text: 'Follow a trader first, then add the widget.', tone: 'error' })
    const pinned = await requestPinWidget({ widgetName: 'CopyFeed' }).catch(() => false)
    setNote({
      text: pinned ? 'Confirm on the next screen to place the widget.' : 'Long-press your home screen, tap Widgets, then find Mintseer.',
      tone: 'ok',
    })
  }

  return (
    <View className="gap-6">
      <View className="gap-2">
        <Text accessibilityRole="header" className="text-[23px] font-semibold text-foreground">
          Copy traders
        </Text>
        <Text className="text-base leading-6 text-muted">
          Follow any wallet. Mintseer alerts you when it buys or sells, and Copy opens the same token for you to buy
          or sell. You choose the amount, and your wallet approves it. Nothing is traded for you.
        </Text>
      </View>

      <View className="gap-2">
        <View className="min-h-14 flex-row items-center gap-2 rounded-full bg-surface pl-4 pr-1.5">
          <Ionicons color={mutedColor} name="person-add-outline" size={18} />
          <TextInput
            accessibilityLabel="Wallet address to follow"
            autoCapitalize="none"
            autoCorrect={false}
            className="min-h-14 flex-1 text-base text-foreground"
            onChangeText={setInput}
            onSubmitEditing={() => add()}
            placeholder="Paste a wallet address to follow"
            placeholderTextColor={mutedColor}
            returnKeyType="done"
            style={input ? MONO : undefined}
            value={input}
          />
          <Pressable
            accessibilityLabel="Paste from clipboard"
            accessibilityRole="button"
            className="h-11 w-11 items-center justify-center rounded-full bg-surface-secondary"
            onPress={async () => {
              const text = (await Clipboard.getStringAsync()).trim()
              if (!text) return setNote({ text: 'Your clipboard is empty. Copy a wallet address first.', tone: 'error' })
              add(text)
            }}
          >
            <Ionicons color={tintColor} name="clipboard-outline" size={20} />
          </Pressable>
        </View>
        <ActionButton disabled={!input.trim()} icon="add-circle" label="Follow this wallet" onPress={() => add()} tone="brand" />
        {note ? (
          <Text accessibilityLiveRegion="polite" className={`text-sm ${note.tone === 'error' ? 'text-fail' : 'text-muted'}`}>
            {note.text}
          </Text>
        ) : null}
      </View>

      {traders.length ? (
        <View className="gap-3">
          <Text className="text-xl font-semibold text-foreground">
            Traders you follow <Text className="text-sm font-normal text-muted">{traders.length} of {MAX_TRADERS}</Text>
          </Text>
          {traders.map((t) => (
            <TraderCard key={t.address} trader={t} />
          ))}
          <ActionButton disabled={busy} icon={busy ? 'hourglass-outline' : 'refresh'} label={busy ? 'Checking...' : 'Check for new trades'} onPress={() => void check(true)} />
          <ActionButton icon="apps" iconRight="chevron-forward" label="Add the traders widget" onPress={() => void addWidget()} tone="soft" />
        </View>
      ) : null}

      <View className="gap-3">
        <View className="gap-0.5">
          <Text className="text-xl font-semibold text-foreground">Busiest traders right now</Text>
          <Text className="text-sm leading-5 text-muted">
            The wallets that traded the most in today&apos;s trending tokens. Big volume is not the same as profit, so
            X-ray a wallet before you follow it.
          </Text>
        </View>
        {top.isPending ? (
          <Skeleton className="h-56 w-full rounded-3xl" />
        ) : top.data?.length ? (
          <View className="overflow-hidden rounded-3xl bg-surface">
            {top.data.map((t, index) => {
              const followed = traders.some((x) => x.address === t.address)
              return (
                <Fragment key={t.address}>
                  {index > 0 ? <ScanUiDivider /> : null}
                  <View className="min-h-16 flex-row items-center gap-3 px-4 py-3">
                    <Text className="w-5 text-sm font-semibold text-muted" style={NUMERIC}>
                      {index + 1}
                    </Text>
                    <Pressable
                      accessibilityHint="Opens the wallet X-ray"
                      accessibilityLabel={`Wallet ${shortAddress(t.address)}, ${formatUsd(t.volumeUsd)} traded`}
                      accessibilityRole="button"
                      className="flex-1 gap-0.5"
                      onPress={() => router.push({ params: { address: t.address }, pathname: '/wallet-xray/[address]' })}
                    >
                      <Text className="text-base font-medium text-foreground" style={MONO}>
                        {shortAddress(t.address)}
                      </Text>
                      <Text className="text-xs text-muted" numberOfLines={1} style={NUMERIC}>
                        {formatUsd(t.volumeUsd)} traded, {t.buys} {t.buys === 1 ? 'buy' : 'buys'}, {t.sells} {t.sells === 1 ? 'sell' : 'sells'}, {t.tokens.slice(0, 2).join(', ')}
                      </Text>
                    </Pressable>
                    <PressableScale
                      accessibilityLabel={followed ? 'Following' : `Follow ${shortAddress(t.address)}`}
                      accessibilityRole="button"
                      className={`min-h-10 flex-row items-center gap-1 rounded-full px-3.5 ${followed ? 'bg-brand/15' : 'bg-accent'}`}
                      onPress={() => (followed ? setNote({ text: 'You already follow this wallet.', tone: 'ok' }) : void follow(t.address))}
                    >
                      <Ionicons color={followed ? tintColor : '#0B0C0F'} name={followed ? 'checkmark' : 'add'} size={16} />
                      <Text className={`text-xs font-semibold ${followed ? 'text-brand' : 'text-accent-foreground'}`}>
                        {followed ? 'Following' : 'Follow'}
                      </Text>
                    </PressableScale>
                  </View>
                </Fragment>
              )
            })}
          </View>
        ) : (
          <View className="gap-3 rounded-3xl bg-surface p-4">
            <Text className="text-base text-muted">Could not load traders right now.</Text>
            <ActionButton icon="refresh" label="Try again" onPress={() => void top.refetch()} size="md" tone="soft" />
          </View>
        )}
        <Text className="text-xs text-muted">Trades provided by CoinGecko.</Text>
      </View>
    </View>
  )
}
