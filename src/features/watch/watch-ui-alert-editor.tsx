import Ionicons from '@expo/vector-icons/Ionicons'
import { type ComponentProps, useState } from 'react'
import { View } from 'react-native'

import { formatPrice, formatUsdWords } from '@/features/scan/util/format'
import { logEvent } from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ActionButton, ChoiceChip } from '@/features/shell/ui/action-button'
import { Sheet } from '@/features/shell/ui/sheet'
import { Text, TextInput } from '@/features/shell/ui/text'

import { type MoveDirection, updateWatch, type WatchItem } from './data-access/watchlist-store'

type IconName = ComponentProps<typeof Ionicons>['name']

const MOVES = [5, 10, 20, 50]
const DIRECTIONS: { value: MoveDirection; label: string; icon: IconName }[] = [
  { icon: 'swap-vertical', label: 'Up or down', value: 'both' },
  { icon: 'trending-up', label: 'Up only', value: 'up' },
  { icon: 'trending-down', label: 'Down only', value: 'down' },
]
const UPDATES = [
  { label: 'Off', value: 0 },
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '1 hour', value: 60 },
  { label: '4 hours', value: 240 },
  { label: '12 hours', value: 720 },
  { label: 'Daily', value: 1440 },
]
const MUTES = [
  { label: '1 hour', value: 1 },
  { label: '8 hours', value: 8 },
  { label: '24 hours', value: 24 },
]

// "0.25", "1.5m", "750k", "2b", "$1,200,000" all work.
export function parseAmount(text: string): number | null {
  const match = /^\$?\s*([\d.,]+)\s*([kmbt])?$/i.exec(text.trim())
  if (!match) return null
  const digits = match[2] ? match[1].replace(/,/g, '.') : match[1].replace(/,(?=\d{3}\b)/g, '').replace(',', '.')
  const scale = { b: 1e9, k: 1e3, m: 1e6, t: 1e12 }[(match[2] ?? '').toLowerCase()] ?? 1
  const value = Number(digits) * scale
  return Number.isFinite(value) && value > 0 ? value : null
}

function compact(value: number | null | undefined): string {
  if (!value) return ''
  if (value >= 1e9) return `${+(value / 1e9).toFixed(2)}b`
  if (value >= 1e6) return `${+(value / 1e6).toFixed(2)}m`
  if (value >= 1e4) return `${+(value / 1e3).toFixed(1)}k`
  return String(value)
}

function Field({
  icon,
  label,
  onChange,
  placeholder,
  tone,
  value,
}: {
  icon: IconName
  label: string
  placeholder: string
  value: string
  onChange: (v: string) => void
  tone: 'up' | 'down'
}) {
  const { mutedColor } = useTheme()
  return (
    <View className="min-h-13 flex-1 flex-row items-center gap-2 rounded-2xl bg-background px-3">
      <Ionicons color={tone === 'up' ? '#34D399' : '#F87171'} name={icon} size={18} />
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        className="min-h-13 flex-1 text-base text-foreground"
        keyboardType="default"
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={mutedColor}
        value={value}
      />
    </View>
  )
}

function Block({ children, hint, icon, title }: { icon: IconName; title: string; hint: string; children: React.ReactNode }) {
  const { tintColor } = useTheme()
  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-2">
        <Ionicons color={tintColor} name={icon} size={18} />
        <Text className="text-base font-semibold text-foreground">{title}</Text>
      </View>
      {children}
      <Text className="text-xs leading-4 text-muted">{hint}</Text>
    </View>
  )
}

// Every alert for one watched token: price and market cap targets, a move alert with a direction, regular price
// updates, and a mute. Nothing changes until Save.
export function WatchUiAlertEditor({ item, onClose, open }: { item: WatchItem; open: boolean; onClose: () => void }) {
  const [above, setAbove] = useState(item.targets?.above ? String(item.targets.above) : '')
  const [below, setBelow] = useState(item.targets?.below ? String(item.targets.below) : '')
  const [capAbove, setCapAbove] = useState(compact(item.targets?.capAbove))
  const [capBelow, setCapBelow] = useState(compact(item.targets?.capBelow))
  const [pct, setPct] = useState(item.move?.pct ?? 10)
  const [direction, setDirection] = useState<MoveDirection>(item.move?.direction ?? 'both')
  const [every, setEvery] = useState(item.updateEveryMin ?? 0)
  const [openedAt] = useState(() => Date.now())
  const [mutedUntil, setMutedUntil] = useState(item.snoozedUntil && item.snoozedUntil > openedAt ? item.snoozedUntil : 0)
  const [error, setError] = useState<string | null>(null)

  const save = () => {
    const fields = { above, below, capAbove, capBelow }
    const parsed = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.trim() ? parseAmount(v) : null]))
    const bad = Object.entries(fields).find(([k, v]) => v.trim() && parsed[k] === null)
    if (bad) return setError('One amount is not a number. Use digits, with k, m or b for big ones: 0.25, 750k, 1.5m.')
    updateWatch(item.mint, {
      move: { direction, pct },
      snoozedUntil: mutedUntil || undefined,
      targets: parsed as WatchItem['targets'],
      updateEveryMin: every,
    })
    const parts = [
      parsed.above ? `price above ${formatPrice(parsed.above)}` : null,
      parsed.below ? `price below ${formatPrice(parsed.below)}` : null,
      parsed.capAbove ? `market cap above ${formatUsdWords(parsed.capAbove)}` : null,
      parsed.capBelow ? `market cap below ${formatUsdWords(parsed.capBelow)}` : null,
      `moves of ${pct}% ${direction === 'both' ? 'either way' : direction}`,
      every ? `update every ${UPDATES.find((u) => u.value === every)?.label}` : null,
    ].filter(Boolean)
    logEvent('watch', `Alerts set for ${item.symbol}`, parts.join(', '))
    onClose()
  }

  const clear = () => {
    updateWatch(item.mint, { move: undefined, snoozedUntil: undefined, targets: undefined, updateEveryMin: 0 })
    logEvent('watch', `Alerts reset for ${item.symbol}`)
    onClose()
  }

  const cap = item.last.marketCapUsd
  return (
    <Sheet
      onClose={onClose}
      open={open}
      subtitle={`Now ${formatPrice(item.last.priceUsd)}${cap ? ` · market cap ${formatUsdWords(cap)}` : ''}`}
      title={`Alerts for ${item.symbol}`}
    >
      <Block hint="In US dollars. Each target alerts once, then clears." icon="pricetag-outline" title="Price target">
        <View className="flex-row gap-2">
          <Field icon="arrow-up" label="Alert when the price rises above" onChange={setAbove} placeholder="Above" tone="up" value={above} />
          <Field icon="arrow-down" label="Alert when the price falls below" onChange={setBelow} placeholder="Below" tone="down" value={below} />
        </View>
      </Block>

      <Block hint="Type 750k, 1.5m or 2b. Each target alerts once, then clears." icon="pie-chart-outline" title="Market cap target">
        <View className="flex-row gap-2">
          <Field icon="arrow-up" label="Alert when the market cap rises above" onChange={setCapAbove} placeholder="Above" tone="up" value={capAbove} />
          <Field icon="arrow-down" label="Alert when the market cap falls below" onChange={setCapBelow} placeholder="Below" tone="down" value={capBelow} />
        </View>
      </Block>

      <Block hint="Measured from the price at your last alert for this token." icon="pulse-outline" title="Big move">
        <View className="flex-row flex-wrap gap-2">
          {MOVES.map((m) => (
            <ChoiceChip active={pct === m} key={m} label={`${m}%`} onPress={() => setPct(m)} />
          ))}
        </View>
        <View className="flex-row flex-wrap gap-2">
          {DIRECTIONS.map((d) => (
            <ChoiceChip active={direction === d.value} icon={d.icon} key={d.value} label={d.label} onPress={() => setDirection(d.value)} />
          ))}
        </View>
      </Block>

      <Block
        hint="A notification with the current price. Android decides the exact time, so updates can arrive a little late."
        icon="time-outline"
        title="Price updates"
      >
        <View className="flex-row flex-wrap gap-2">
          {UPDATES.map((u) => (
            <ChoiceChip active={every === u.value} key={u.value} label={u.label} onPress={() => setEvery(u.value)} />
          ))}
        </View>
      </Block>

      <Block
        hint={mutedUntil ? `No alerts for ${item.symbol} until ${new Date(mutedUntil).toLocaleString('en-US', { day: 'numeric', hour: '2-digit', minute: '2-digit', month: 'short' })}.` : 'Pause every alert for this token for a while.'}
        icon="moon-outline"
        title="Mute"
      >
        <View className="flex-row flex-wrap gap-2">
          <ChoiceChip active={!mutedUntil} label="Not muted" onPress={() => setMutedUntil(0)} />
          {MUTES.map((m) => (
            <ChoiceChip key={m.value} label={m.label} onPress={() => setMutedUntil(openedAt + m.value * 3_600_000)} />
          ))}
        </View>
      </Block>

      {error ? (
        <Text accessibilityLiveRegion="polite" className="text-sm text-fail">
          {error}
        </Text>
      ) : null}
      <View className="gap-3">
        <ActionButton icon="notifications" label="Save alerts" onPress={save} />
        <ActionButton icon="refresh" label="Reset to default" onPress={clear} size="md" tone="danger" />
      </View>
    </Sheet>
  )
}
