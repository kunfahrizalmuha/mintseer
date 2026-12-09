import Ionicons from '@expo/vector-icons/Ionicons'
import { type Href, useFocusEffect, useRouter } from 'expo-router'
import { Fragment, useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { AppState, Pressable, RefreshControl, ScrollView, View } from 'react-native'
import { FadeInItem } from '@/features/shell/ui/motion'

import { formatAge, formatPrice, formatSignedPercent } from '@/features/scan/util/format'
import { ScanUiDivider, ScanUiSection } from '@/features/scan/ui/scan-ui-section'
import { LEVEL, NUMERIC, STATUS } from '@/features/scan/ui/scan-ui-tokens'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { TokenLogo } from '@/features/shell/ui/token-logo'

import { alertsAllowed, requestAlertPermission } from './data-access/alerts'
import { refreshWatchlist } from './data-access/refresh-watchlist'
import {
  FREE_WATCH_LIMIT,
  isSeekerVerified,
  removeWatch,
  useWatchlist,
  type WatchItem,
} from './data-access/watchlist-store'
import { updateWatchlistWidget } from './widget/widget-task-handler'
import { CopyFeature } from '@/features/copy/copy-feature'

import { WatchUiControls } from './watch-ui-controls'
import { WatchUiEmptyPopup, WatchUiWidgetPicker } from './watch-ui-widget-picker'
import { ActionButton } from '@/features/shell/ui/action-button'
import { Text } from '@/features/shell/ui/text'

function WatchRow({ item, onPress }: { item: WatchItem; onPress: () => void }) {
  const { mutedColor } = useTheme()
  const change = item.last.change24h
  const tone =
    change === null || change === 0
      ? 'text-muted'
      : change > 0
        ? 'text-pass'
        : 'text-fail'
  const level = LEVEL[item.level]
  return (
    <Pressable
      accessibilityHint="Opens the full check"
      accessibilityLabel={`${item.symbol}, ${item.level} risk, ${formatPrice(item.last.priceUsd)}`}
      accessibilityRole="button"
      android_ripple={{ color: '#80808033' }}
      className="min-h-16 flex-row items-center gap-3 px-4 py-3"
      onPress={onPress}
    >
      <TokenLogo mint={item.mint} size={40} symbol={item.symbol} uri={item.imageUrl} />
      <View className="flex-1 gap-0.5">
        <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
          {item.symbol} <Text className="font-normal text-muted">{item.name}</Text>
        </Text>
        <Text className={`text-sm ${STATUS[level.status].textClass}`} style={NUMERIC}>
          {item.level} risk · {item.score}/100
        </Text>
      </View>
      <View className="items-end gap-0.5">
        <Text className="text-base font-medium text-foreground" style={NUMERIC}>
          {formatPrice(item.last.priceUsd)}
        </Text>
        <Text className={`text-sm ${tone}`} style={NUMERIC}>
          {formatSignedPercent(change)} 24h
        </Text>
      </View>
      <Ionicons color={mutedColor} name="chevron-forward" size={16} />
    </Pressable>
  )
}

// The Watch tab has two views: tokens and traders. Shortcuts elsewhere can ask for one.
type WatchView = 'tokens' | 'traders'
let wantedView: { view: WatchView; n: number } | null = null
const viewListeners = new Set<() => void>()
export function showWatchView(view: WatchView) {
  wantedView = { n: (wantedView?.n ?? 0) + 1, view }
  viewListeners.forEach((l) => l())
}

function ViewSwitch({ onChange, view }: { view: WatchView; onChange: (v: WatchView) => void }) {
  const { mutedColor, onAccentColor } = useTheme()
  const options: { key: WatchView; label: string; icon: 'eye-outline' | 'people-outline' }[] = [
    { icon: 'eye-outline', key: 'tokens', label: 'Tokens' },
    { icon: 'people-outline', key: 'traders', label: 'Copy traders' },
  ]
  return (
    <View accessibilityRole="tablist" className="flex-row rounded-full bg-surface p-1">
      {options.map((o) => (
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: view === o.key }}
          className={`min-h-11 flex-1 flex-row items-center justify-center gap-2 rounded-full ${view === o.key ? 'bg-accent' : ''}`}
          key={o.key}
          onPress={() => onChange(o.key)}
        >
          <Ionicons color={view === o.key ? onAccentColor : mutedColor} name={o.icon} size={18} />
          <Text className={`text-sm font-semibold ${view === o.key ? 'text-accent-foreground' : 'text-muted'}`}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  )
}

export function WatchFeatureList() {
  const [view, setView] = useState<WatchView>(() => wantedView?.view ?? 'tokens')
  const request = useSyncExternalStore(
    (l) => {
      viewListeners.add(l)
      return () => viewListeners.delete(l)
    },
    () => wantedView,
  )
  const [seenView, setSeenView] = useState(() => wantedView?.n ?? 0)
  if (request && request.n !== seenView) {
    setSeenView(request.n)
    setView(request.view)
  }
  const router = useRouter()
  const { tintColor } = useTheme()
  const items = useWatchlist()
  const [refreshing, setRefreshing] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [alertsOn, setAlertsOn] = useState<boolean | null>(null)
  const seeker = isSeekerVerified()

  useFocusEffect(
    useCallback(() => {
      void alertsAllowed().then(setAlertsOn)
    }, []),
  )
  // Coming back from Android settings, where notifications may have just been switched on.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void alertsAllowed().then(setAlertsOn)
    })
    return () => sub.remove()
  }, [])

  const checkNow = async () => {
    setRefreshing(true)
    setMessage(null)
    try {
      const { alerts } = await refreshWatchlist({ notify: true })
      await updateWatchlistWidget()
      setMessage(
        alerts.length
          ? `${alerts.length} alert${alerts.length === 1 ? '' : 's'} sent.`
          : 'Checked just now. Nothing crossed an alert line.',
      )
    } catch {
      setMessage('Could not refresh right now. Check your connection and try again.')
    } finally {
      setRefreshing(false)
    }
  }

  const [picker, setPicker] = useState<'widgets' | 'empty' | null>(null)
  const addWidget = () => setPicker(items.length ? 'widgets' : 'empty')

  const newest = items.reduce((latest, item) => Math.max(latest, item.last.updatedAt), 0)

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-6 px-4 pt-4 pb-10"
      refreshControl={<RefreshControl onRefresh={() => void checkNow()} refreshing={refreshing} />}
    >
      <ViewSwitch onChange={setView} view={view} />
      {view === 'traders' ? <CopyFeature /> : null}
      {view === 'tokens' ? (
        <>
      <View className="gap-2">
        <Text accessibilityRole="header" className="text-[23px] font-semibold text-foreground">
          Watchlist
        </Text>
        <Text className="text-base leading-6 text-muted">
          Mintseer checks these in the background and alerts you when the price moves 10%, pool money drops 25%, or
          someone switches minting or freezing back on. Tap Edit alerts under a token to set your own.
        </Text>
      </View>

      {items.length ? (
        <ScanUiSection
          note={`${seeker ? `${items.length} watched` : `${items.length} of ${FREE_WATCH_LIMIT} free slots`}${newest ? ` · updated ${formatAge(new Date(newest).toISOString())} ago` : ''}`}
          title="Tokens you watch"
        >
          {items.map((item, index) => (
            <Fragment key={item.mint}>
              {index > 0 ? <ScanUiDivider /> : null}
              <FadeInItem index={index}>
                <WatchRow
                  item={item}
                  onPress={() => router.push({ params: { mint: item.mint }, pathname: '/token/[mint]' })}
                />
                <WatchUiControls item={item} pinned={index === 0} />
              </FadeInItem>
            </Fragment>
          ))}
        </ScanUiSection>
      ) : (
        <FadeInItem className="items-center gap-3 rounded-xl border border-dashed border-border px-5 py-8">
          <View className="h-14 w-14 items-center justify-center rounded-full bg-brand/10">
            <Ionicons color={tintColor} name="eye-outline" size={28} />
          </View>
          <Text className="text-base font-semibold text-foreground">Nothing watched yet</Text>
          <Text className="text-center text-sm leading-5 text-muted">
            Check a token, then tap Watch. It shows up here and on your home-screen widget.
          </Text>
          <View className="w-full gap-2 pt-1">
            <ActionButton icon="shield-checkmark" label="Check a token" onPress={() => router.navigate('/')} />
            <ActionButton
              iconRight="arrow-forward"
              label="Find one in Explore"
              onPress={() => router.navigate('/discover' as Href)}
              tone="outline"
            />
          </View>
        </FadeInItem>
      )}

      <View className="gap-3">
        {items.length ? (
          <ActionButton
            disabled={refreshing}
            icon={refreshing ? 'hourglass-outline' : 'refresh'}
            label={refreshing ? 'Checking...' : 'Check all now'}
            onPress={() => void checkNow()}
          />
        ) : null}
        <ActionButton icon="apps" iconRight="chevron-forward" label="Add widget to home screen" onPress={addWidget} tone="soft" />
        {message ? (
          <Text accessibilityLiveRegion="polite" className="text-sm text-muted">
            {message}
          </Text>
        ) : null}
      </View>

      <View className="gap-2 rounded-3xl bg-surface p-4">
        <Text className="text-base font-semibold text-foreground">
          Alerts are {alertsOn === null ? '...' : alertsOn ? 'on' : 'off'}
        </Text>
        {alertsOn === false ? (
          <ActionButton
            icon="notifications"
            label="Turn on alerts"
            onPress={() => void requestAlertPermission(true).then(setAlertsOn)}
            tone="brand"
          />
        ) : (
          <Text className="text-sm leading-5 text-muted">
            Android runs background checks about every 15 minutes or later to save battery.
          </Text>
        )}
        {!seeker ? (
          <Text className="text-sm leading-5 text-muted">
            Seeker owners watch without a limit: connect the wallet that holds your Seeker Genesis Token.
          </Text>
        ) : (
          <Text className="text-sm font-medium text-pass">
            Seeker verified: no watch limit.
          </Text>
        )}
      </View>

      {items.length ? (
        <Pressable
          accessibilityRole="button"
          className="min-h-12 justify-center self-start"
          onPress={() => items.forEach((x) => removeWatch(x.mint))}
        >
          <Text className="text-sm text-fail">Remove all watched tokens</Text>
        </Pressable>
      ) : null}
        </>
      ) : null}
      <WatchUiWidgetPicker onClose={() => setPicker(null)} onResult={setMessage} open={picker === 'widgets'} />
      <WatchUiEmptyPopup onClose={() => setPicker(null)} open={picker === 'empty'} />
    </ScrollView>
  )
}
