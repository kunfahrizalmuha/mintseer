import { useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { Skeleton } from 'heroui-native/skeleton'
import { useEffect, useState } from 'react'
import { PanResponder, Pressable, View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg'

import { apiGet } from '@/features/api/api-client'
import type { TokenFacts } from '@/features/scan/data-access/token-facts'
import { formatPrice, formatSignedPercent, formatUsd } from '@/features/scan/util/format'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { Text } from '@/features/shell/ui/text'

import { ScanUiSection } from './scan-ui-section'
import { NUMERIC } from './scan-ui-tokens'

type Range = {
  key: string
  label: string
  timeframe: 'minute' | 'hour' | 'day'
  aggregate: number
  limit: number
}
const RANGES: Range[] = [
  { aggregate: 5, key: '1h', label: '1H', limit: 12, timeframe: 'minute' },
  { aggregate: 1, key: '24h', label: '24H', limit: 24, timeframe: 'hour' },
  { aggregate: 4, key: '7d', label: '7D', limit: 42, timeframe: 'hour' },
  { aggregate: 1, key: '30d', label: '30D', limit: 30, timeframe: 'day' },
  { aggregate: 1, key: '90d', label: '90D', limit: 90, timeframe: 'day' },
]
const LINE_HEIGHT = 168
const VOLUME_HEIGHT = 30
const PAD = 10

type Candle = { t: number; open: number; close: number; volume: number }
type Ohlcv = { data?: { attributes?: { ohlcv_list?: number[][] } } }

const AnimatedPath = Animated.createAnimatedComponent(Path)

function useCandles(mint: string, range: Range) {
  return useQuery({
    queryFn: async (): Promise<Candle[]> => {
      const doc = await apiGet<Ohlcv>(`/v1/cg/onchain/networks/solana/tokens/${mint}/ohlcv/${range.timeframe}`, {
        aggregate: range.aggregate,
        limit: range.limit,
      })
      // Newest first from the API; the chart draws oldest to newest.
      return (doc?.data?.attributes?.ohlcv_list ?? [])
        .map((row) => ({ close: row[4] ?? 0, open: row[1] ?? 0, t: row[0] ?? 0, volume: row[5] ?? 0 }))
        .filter((c) => c.close > 0)
        .reverse()
    },
    queryKey: ['ohlcv', mint, range.key],
    staleTime: 60_000,
  })
}

function timeLabel(seconds: number, range: Range): string {
  const date = new Date(seconds * 1000)
  return range.timeframe === 'day'
    ? date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
    : date.toLocaleString('en-US', { day: 'numeric', hour: 'numeric', minute: '2-digit', month: 'short' })
}

function Segmented<T extends string>({
  items,
  onChange,
  value,
}: {
  items: { key: T; label: string; disabled?: boolean }[]
  value: T
  onChange: (key: T) => void
}) {
  return (
    <View accessibilityRole="tablist" className="flex-row rounded-full bg-surface-secondary p-1">
      {items.map((item) => {
        const selected = item.key === value
        return (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ disabled: item.disabled, selected }}
            className={`min-h-9 flex-1 items-center justify-center rounded-full px-3 ${selected ? 'bg-accent' : ''} ${item.disabled ? 'opacity-40' : ''}`}
            disabled={item.disabled}
            key={item.key}
            onPress={() => onChange(item.key)}
          >
            <Text className={`text-sm font-medium ${selected ? 'text-accent-foreground' : 'text-foreground'}`}>
              {item.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

// Price or market value over time. The line draws itself in, the area under it fades in, volume sits underneath,
// and a sideways drag reads the value at any point.
export function ScanUiChart({ facts }: { facts: TokenFacts }) {
  const { isLight, mutedColor } = useTheme()
  const [range, setRange] = useState<Range>(RANGES[1]!)
  const [mode, setMode] = useState<'price' | 'cap'>('price')
  const [width, setWidth] = useState(0)
  const [scrub, setScrub] = useState<number | null>(null)
  const candles = useCandles(facts.mint, range)
  const data = candles.data ?? []

  // Market value follows the price at a constant supply: value = price x circulating (or fully diluted) supply.
  const capBase = facts.marketCapUsd ?? facts.fdvUsd
  const capLabel = facts.marketCapUsd ? 'Mkt cap' : 'FDV'
  const supply = capBase && facts.priceUsd ? capBase / facts.priceUsd : null
  const factor = mode === 'cap' && supply ? supply : 1
  const values = data.map((c) => c.close * factor)
  const format = (v: number | null) => (mode === 'cap' ? formatUsd(v) : formatPrice(v))

  const first = values[0] ?? null
  const last = values.at(-1) ?? null
  const shown = scrub !== null ? (values[scrub] ?? last) : last
  const change = first && shown ? ((shown - first) / first) * 100 : null
  const up = change === null || change >= 0
  const stroke = change === null || change === 0 ? mutedColor : up ? (isLight ? '#047857' : '#34D399') : isLight ? '#B91C1C' : '#F87171'

  const geometry = (() => {
    if (values.length < 2 || width <= 0) return null
    const min = Math.min(...values)
    const max = Math.max(...values)
    const span = max - min || max || 1
    const x = (i: number) => (i / (values.length - 1)) * width
    const y = (v: number) => PAD + (1 - (v - min) / span) * (LINE_HEIGHT - PAD * 2)
    const points = values.map((v, i) => [x(i), y(v)] as const)
    const line = points.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ')
    const area = `${line} L${width},${LINE_HEIGHT} L0,${LINE_HEIGHT} Z`
    let length = 0
    for (let i = 1; i < points.length; i++) {
      length += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1])
    }
    const maxVolume = Math.max(...data.map((c) => c.volume), 1)
    return { area, baseline: y(values[0]!), length, line, maxVolume, points, x }
  })()

  // Draw the line in whenever the series changes.
  const progress = useSharedValue(0)
  useEffect(() => {
    progress.set(0)
    progress.set(withTiming(1, { duration: 750, easing: Easing.out(Easing.cubic) }))
  }, [geometry?.line, progress])
  const lineProps = useAnimatedProps(() => ({
    strokeDashoffset: (geometry?.length ?? 0) * (1 - progress.get()),
  }))
  const areaStyle = useAnimatedStyle(() => ({ opacity: progress.get() }))

  // The chart layers all start at the box origin, so the touch position is already relative to the chart.
  const scrubTo = (touchX: number) => {
    if (!geometry || values.length < 2) return
    const ratio = Math.min(1, Math.max(0, touchX / width))
    const index = Math.round(ratio * (values.length - 1))
    if (index !== scrub) void Haptics.selectionAsync().catch(() => undefined)
    setScrub(index)
  }

  const responder = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderGrant: (e) => scrubTo(e.nativeEvent.locationX),
    onPanResponderMove: (e) => scrubTo(e.nativeEvent.locationX),
    onPanResponderRelease: () => setScrub(null),
    onPanResponderTerminate: () => setScrub(null),
    onPanResponderTerminationRequest: () => false,
    onStartShouldSetPanResponder: () => false,
  })

  const point = scrub !== null && geometry ? geometry.points[scrub] : null
  const candleAt = scrub !== null ? data[scrub] : data.at(-1)

  return (
    <ScanUiSection icon="trending-up-outline" title={mode === 'cap' ? `${capLabel} chart` : 'Price chart'}>
      <View className="gap-4 p-4">
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1 gap-1">
            <Text
              className="text-[28px] font-bold leading-9 tracking-tight text-foreground"
              numberOfLines={1}
              style={NUMERIC}
            >
              {candles.isPending ? ' ' : format(shown)}
            </Text>
            <Text className={`text-sm ${up ? 'text-pass' : 'text-fail'}`} numberOfLines={1} style={NUMERIC}>
              {change === null
                ? ' '
                : `${up ? '▲' : '▼'} ${formatSignedPercent(change)}  ${scrub !== null && candleAt ? timeLabel(candleAt.t, range) : `past ${range.label}`}`}
            </Text>
          </View>
          <View className="w-48">
            <Segmented
              items={[
                { key: 'price', label: 'Price' },
                { disabled: !supply, key: 'cap', label: capLabel },
              ]}
              onChange={setMode}
              value={mode}
            />
          </View>
        </View>

        <View
          {...responder.panHandlers}
          accessibilityHint="Drag sideways to read the value at any point"
          accessibilityLabel={`${mode === 'cap' ? capLabel : 'Price'} chart, past ${range.label}`}
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          style={{ height: LINE_HEIGHT + VOLUME_HEIGHT }}
        >
          {candles.isPending ? (
            <Skeleton className="h-full w-full rounded-2xl" />
          ) : !geometry ? (
            <View className="h-full items-center justify-center">
              <Text className="text-center text-sm text-muted">Not enough trading history for this range yet.</Text>
            </View>
          ) : (
            <>
              <Animated.View style={[{ height: LINE_HEIGHT, left: 0, position: 'absolute', top: 0, width }, areaStyle]}>
                <Svg height={LINE_HEIGHT} width={width}>
                  <Defs>
                    <LinearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1">
                      <Stop offset="0" stopColor={stroke} stopOpacity={0.28} />
                      <Stop offset="1" stopColor={stroke} stopOpacity={0} />
                    </LinearGradient>
                  </Defs>
                  <Path d={geometry.area} fill="url(#chartFill)" />
                  <Line
                    stroke={mutedColor}
                    strokeDasharray="3 5"
                    strokeOpacity={0.5}
                    strokeWidth={1}
                    x1={0}
                    x2={width}
                    y1={geometry.baseline}
                    y2={geometry.baseline}
                  />
                </Svg>
              </Animated.View>
              <Svg height={LINE_HEIGHT + VOLUME_HEIGHT} width={width}>
                <AnimatedPath
                  animatedProps={lineProps}
                  d={geometry.line}
                  fill="none"
                  stroke={stroke}
                  strokeDasharray={`${geometry.length} ${geometry.length}`}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2.25}
                />
                {data.map((c, i) => {
                  const barWidth = Math.max(1.5, (width / data.length) * 0.6)
                  const h = Math.max(1, (c.volume / geometry.maxVolume) * (VOLUME_HEIGHT - 4))
                  return (
                    <Rect
                      fill={c.close >= c.open ? (isLight ? '#047857' : '#34D399') : isLight ? '#B91C1C' : '#F87171'}
                      fillOpacity={scrub === null || scrub === i ? 0.35 : 0.15}
                      height={h}
                      key={c.t}
                      rx={1}
                      width={barWidth}
                      x={geometry.x(i) - barWidth / 2}
                      y={LINE_HEIGHT + VOLUME_HEIGHT - h}
                    />
                  )
                })}
                {point ? (
                  <>
                    <Line
                      stroke={mutedColor}
                      strokeWidth={1}
                      x1={point[0]}
                      x2={point[0]}
                      y1={0}
                      y2={LINE_HEIGHT + VOLUME_HEIGHT}
                    />
                    <Circle cx={point[0]} cy={point[1]} fill={stroke} r={5} />
                    <Circle cx={point[0]} cy={point[1]} fill="none" r={9} stroke={stroke} strokeOpacity={0.35} strokeWidth={2} />
                  </>
                ) : (
                  <Circle cx={geometry.points.at(-1)![0] - 2} cy={geometry.points.at(-1)![1]} fill={stroke} r={4} />
                )}
              </Svg>
            </>
          )}
        </View>

        <Segmented
          items={RANGES.map((r) => ({ key: r.key, label: r.label }))}
          onChange={(key) => {
            setScrub(null)
            setRange(RANGES.find((r) => r.key === key) ?? RANGES[1]!)
          }}
          value={range.key}
        />

        {values.length >= 2 ? (
          <View className="flex-row justify-between">
            <Text className="text-xs text-muted" style={NUMERIC}>
              Low {format(Math.min(...values))}
            </Text>
            <Text className="text-xs text-muted" style={NUMERIC}>
              High {format(Math.max(...values))}
            </Text>
          </View>
        ) : null}
        <Text className="text-xs leading-4 text-muted">
          {mode === 'cap'
            ? `${capLabel} is the price times the token supply. Candles from CoinGecko onchain data.`
            : 'Closing price per candle, volume underneath. Candles from CoinGecko onchain data.'}
        </Text>
      </View>
    </ScanUiSection>
  )
}
