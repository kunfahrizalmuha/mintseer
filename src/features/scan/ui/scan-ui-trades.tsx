import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import { Fragment, useState } from 'react'
import { Pressable, View } from 'react-native'

import type { TokenFacts, TradeRow, TraderRow } from '@/features/scan/data-access/token-facts'
import { formatCount, formatShortAge, formatUsd, shortAddress } from '@/features/scan/util/format'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { FadeInItem } from '@/features/shell/ui/motion'
import { Text } from '@/features/shell/ui/text'

import { openLink, ScanUiDivider, ScanUiSection } from './scan-ui-section'
import { MONO, NUMERIC } from './scan-ui-tokens'

const FIRST = 8

function compactAmount(value: number | null): string {
  if (value === null) return ''
  if (value >= 1e9) return `${(value / 1e9).toFixed(2)}B`
  if (value >= 1e6) return `${(value / 1e6).toFixed(2)}M`
  if (value >= 1e3) return `${(value / 1e3).toFixed(1)}K`
  return value.toLocaleString('en-US', { maximumFractionDigits: value >= 1 ? 2 : 6 })
}

function SidePill({ kind }: { kind: 'buy' | 'sell' }) {
  const buy = kind === 'buy'
  return (
    <View className={`w-14 items-center rounded-full py-1 ${buy ? 'bg-pass/15' : 'bg-fail/15'}`}>
      <Text className={`text-xs font-semibold ${buy ? 'text-pass' : 'text-fail'}`}>{buy ? 'Buy' : 'Sell'}</Text>
    </View>
  )
}

function TradeLine({ symbol, trade }: { trade: TradeRow; symbol: string }) {
  const router = useRouter()
  return (
    <Pressable
      accessibilityHint="Opens this wallet in Wallet X-ray. Long press opens the transaction."
      accessibilityLabel={`${trade.kind === 'buy' ? 'Buy' : 'Sell'} of ${formatUsd(trade.usd)} by ${shortAddress(trade.wallet)}`}
      accessibilityRole="button"
      android_ripple={{ color: '#80808026' }}
      className="min-h-14 flex-row items-center gap-3 px-4 py-2.5"
      onLongPress={() => {
        if (!trade.txHash) return
        void Haptics.selectionAsync().catch(() => undefined)
        openLink(`https://solscan.io/tx/${trade.txHash}`)
      }}
      onPress={() => router.push({ params: { address: trade.wallet }, pathname: '/wallet-xray/[address]' })}
    >
      <SidePill kind={trade.kind} />
      <View className="flex-1 gap-0.5">
        <Text className="text-base font-semibold text-foreground" style={NUMERIC}>
          {formatUsd(trade.usd)}
        </Text>
        <Text className="text-xs text-muted" numberOfLines={1} style={NUMERIC}>
          {compactAmount(trade.tokenAmount)} {symbol}
          {trade.dex ? ` on ${trade.dex.replace(/[-_]/g, ' ')}` : ''}
        </Text>
      </View>
      <View className="items-end gap-0.5">
        <Text className="text-xs text-foreground" style={MONO}>
          {shortAddress(trade.wallet)}
        </Text>
        <Text className="text-xs text-muted">{formatShortAge(trade.at)} ago</Text>
      </View>
    </Pressable>
  )
}

function TraderLine({ rank, trader }: { trader: TraderRow; rank: number }) {
  const router = useRouter()
  const { mutedColor } = useTheme()
  const net = trader.netUsd
  return (
    <Pressable
      accessibilityHint="Opens this wallet in Wallet X-ray"
      accessibilityRole="button"
      android_ripple={{ color: '#80808026' }}
      className="min-h-14 flex-row items-center gap-3 px-4 py-2.5"
      onPress={() => router.push({ params: { address: trader.wallet }, pathname: '/wallet-xray/[address]' })}
    >
      <Text className="w-5 text-center text-sm font-semibold text-muted" style={NUMERIC}>
        {rank}
      </Text>
      <View className="flex-1 gap-0.5">
        <Text className="text-sm text-foreground" style={MONO}>
          {shortAddress(trader.wallet)}
        </Text>
        <Text className="text-xs text-muted" style={NUMERIC}>
          {trader.buys} buy{trader.buys === 1 ? '' : 's'}, {trader.sells} sell{trader.sells === 1 ? '' : 's'}
        </Text>
      </View>
      <View className="items-end gap-0.5">
        <Text className="text-sm font-semibold text-foreground" style={NUMERIC}>
          {formatUsd(trader.volumeUsd)}
        </Text>
        <Text className={`text-xs ${net >= 0 ? 'text-pass' : 'text-fail'}`} style={NUMERIC}>
          {net >= 0 ? 'Net buyer ' : 'Net seller '}
          {formatUsd(Math.abs(net))}
        </Text>
      </View>
      <Ionicons color={mutedColor} name="chevron-forward" size={16} />
    </Pressable>
  )
}

// Who is trading the token right now: the newest trades and the most active wallets, from CoinGecko onchain trades.
export function ScanUiTrades({ facts }: { facts: TokenFacts }) {
  const trades = facts.trades
  const [view, setView] = useState<'latest' | 'traders'>('latest')
  const [showAll, setShowAll] = useState(false)
  if (!trades || !trades.latest?.length) return null
  const total = trades.buyVolumeUsd + trades.sellVolumeUsd
  const buyShare = total > 0 ? trades.buyVolumeUsd / total : 0.5
  const latest = showAll ? trades.latest : trades.latest.slice(0, FIRST)

  return (
    <ScanUiSection
      collapseKey="trades"
      icon="swap-vertical-outline"
      note={`Last ${formatCount(trades.count)} trades: ${trades.buyCount} ${trades.buyCount === 1 ? 'buy' : 'buys'} and ${trades.sellCount} ${trades.sellCount === 1 ? 'sell' : 'sells'}.`}
      title="Recent trades"
    >
      <View className="gap-2 px-4 pb-2 pt-4">
        <View className="flex-row justify-between">
          <Text className="text-xs font-medium text-pass" style={NUMERIC}>
            Bought {formatUsd(trades.buyVolumeUsd)}
          </Text>
          <Text className="text-xs font-medium text-fail" style={NUMERIC}>
            Sold {formatUsd(trades.sellVolumeUsd)}
          </Text>
        </View>
        <View
          accessibilityLabel={`${Math.round(buyShare * 100)}% of the volume was buying`}
          className="h-2 flex-row overflow-hidden rounded-full bg-fail"
        >
          <View className="h-2 bg-pass" style={{ width: `${Math.round(buyShare * 100)}%` }} />
        </View>
      </View>
      <View accessibilityRole="tablist" className="mx-4 my-2 flex-row rounded-full bg-surface-secondary p-1">
        {(
          [
            ['latest', 'Latest trades'],
            ['traders', 'Top traders'],
          ] as const
        ).map(([key, label]) => (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: view === key }}
            className={`min-h-9 flex-1 items-center justify-center rounded-full ${view === key ? 'bg-accent' : ''}`}
            key={key}
            onPress={() => setView(key)}
          >
            <Text className={`text-sm font-medium ${view === key ? 'text-accent-foreground' : 'text-foreground'}`}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      {view === 'latest'
        ? latest.map((trade, index) => (
            <Fragment key={`${trade.txHash ?? trade.at}-${index}`}>
              {index > 0 ? <ScanUiDivider /> : null}
              <FadeInItem index={index % FIRST}>
                <TradeLine symbol={facts.symbol} trade={trade} />
              </FadeInItem>
            </Fragment>
          ))
        : trades.topTraders.map((trader, index) => (
            <Fragment key={trader.wallet}>
              {index > 0 ? <ScanUiDivider /> : null}
              <FadeInItem index={index}>
                <TraderLine rank={index + 1} trader={trader} />
              </FadeInItem>
            </Fragment>
          ))}
      {view === 'latest' && trades.latest.length > FIRST ? (
        <Pressable
          accessibilityRole="button"
          className="min-h-12 flex-row items-center justify-center gap-1 border-t border-border"
          onPress={() => setShowAll((v) => !v)}
        >
          <Text className="text-sm font-medium text-brand">
            {showAll ? 'Show fewer' : `Show ${trades.latest.length - FIRST} more`}
          </Text>
        </Pressable>
      ) : null}
      <Text className="px-4 pb-4 pt-2 text-xs text-muted">
        {view === 'latest'
          ? 'Tap a trade to X-ray the wallet, long press to open the transaction. Data from CoinGecko.'
          : `Ranked by trading volume across the last ${formatCount(trades.count)} trades. Data from CoinGecko.`}
      </Text>
    </ScanUiSection>
  )
}
