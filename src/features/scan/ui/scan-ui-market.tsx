import { View } from 'react-native'
import type { TokenFacts } from '@/features/scan/data-access/token-facts'
import { formatAge, formatCount, formatPrice, formatSignedPercent, formatUsd } from '@/features/scan/util/format'

import { ScanUiDivider, ScanUiSection, ScanUiStatRow } from './scan-ui-section'
import { NUMERIC } from './scan-ui-tokens'
import { Text } from '@/features/shell/ui/text'

function Change({ label, value }: { label: string; value: number | null }) {
  const tone =
    value === null || value === 0
      ? 'text-muted'
      : value > 0
        ? 'text-pass'
        : 'text-fail'
  const arrow = value === null || value === 0 ? '' : value > 0 ? '▲ ' : '▼ '
  return (
    <View className="flex-1 items-center gap-0.5 py-3">
      <Text className="text-xs text-muted">{label}</Text>
      <Text className={`text-sm font-medium ${tone}`} style={NUMERIC}>
        {arrow}
        {formatSignedPercent(value)}
      </Text>
    </View>
  )
}

export function ScanUiMarket({ facts }: { facts: TokenFacts }) {
  const pool = facts.mainPool
  const change = pool?.tokenIsBase ? pool.change : null
  const tx = pool?.tx24h
  const marketCapLabel = facts.marketCapUsd !== null ? 'Market value' : 'Fully diluted value'

  return (
    <ScanUiSection
      collapseKey="market"
      icon="stats-chart-outline"
      note="Live onchain prices across Solana trading pools."
      title="Market"
    >
      <View className="gap-1 px-4 pt-4 pb-2">
        <Text className="text-sm text-muted">Price</Text>
        <Text className="text-[33px] font-semibold text-foreground" style={NUMERIC}>
          {formatPrice(facts.priceUsd)}
        </Text>
      </View>
      {change ? (
        <View className="flex-row border-t border-border">
          <Change label="5 min" value={change.m5} />
          <Change label="1 hour" value={change.h1} />
          <Change label="6 hours" value={change.h6} />
          <Change label="24 hours" value={change.h24} />
        </View>
      ) : null}
      <ScanUiDivider />
      <ScanUiStatRow
        icon="pie-chart-outline"
        label={marketCapLabel}
        value={formatUsd(facts.marketCapUsd ?? facts.fdvUsd)}
      />
      <ScanUiDivider />
      <ScanUiStatRow icon="water-outline" label="Money in trading pools" value={formatUsd(facts.liquidityUsd)} />
      <ScanUiDivider />
      <ScanUiStatRow icon="swap-vertical-outline" label="Traded in 24 hours" value={formatUsd(facts.volume24hUsd)} />
      {tx ? (
        <>
          <ScanUiDivider />
          <ScanUiStatRow
            icon="repeat-outline"
            label="Buys and sells, 24 hours"
            value={`${formatCount(tx.buys)} buys · ${formatCount(tx.sells)} sells`}
          />
        </>
      ) : null}
      <ScanUiDivider />
      <ScanUiStatRow icon="people-outline" label="Holders" value={formatCount(facts.holders.count)} />
      <ScanUiDivider />
      <ScanUiStatRow
        icon="time-outline"
        label="Trading since"
        value={facts.firstTradedAt ? `${formatAge(facts.firstTradedAt, facts.fetchedAt)} ago` : 'Unknown'}
      />
    </ScanUiSection>
  )
}
