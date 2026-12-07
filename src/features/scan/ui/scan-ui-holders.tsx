import { Fragment } from 'react'
import { useRouter } from 'expo-router'
import { Pressable, View } from 'react-native'
import type { TokenFacts } from '@/features/scan/data-access/token-facts'
import { formatPercent, shortAddress, toNumber } from '@/features/scan/util/format'

import { ScanUiDivider, ScanUiSection } from './scan-ui-section'
import { MONO, NUMERIC } from './scan-ui-tokens'
import { Text } from '@/features/shell/ui/text'

const BANDS = [
  { className: 'bg-neutral-800 dark:bg-neutral-200', key: 'top10', label: 'Top 10' },
  { className: 'bg-neutral-500 dark:bg-neutral-400', key: 'from11to20', label: '11 to 20' },
  { className: 'bg-neutral-400 dark:bg-neutral-600', key: 'from21to40', label: '21 to 40' },
  { className: 'bg-surface-secondary', key: 'rest', label: 'Everyone else' },
] as const

export function ScanUiHolders({ facts }: { facts: TokenFacts }) {
  const router = useRouter()
  const d = facts.holders.distribution
  const top = facts.holders.top
  if (!d && !top.length) return null

  return (
    <ScanUiSection
      collapseKey="holders"
      note="Some of the largest wallets are exchanges or trading pools, not people."
      icon="people-circle-outline"
      title="Who holds it"
    >
      {d ? (
        <View className="gap-3 p-4">
          <View
            accessibilityLabel={`Top 10 wallets hold ${formatPercent(d.top10, 0)}`}
            className="h-3 flex-row overflow-hidden rounded-md"
          >
            {BANDS.map((band) => {
              const value = d[band.key] ?? 0
              return value > 0 ? <View className={band.className} key={band.key} style={{ flex: value }} /> : null
            })}
          </View>
          <View className="flex-row flex-wrap gap-x-4 gap-y-1">
            {BANDS.map((band) =>
              d[band.key] !== null ? (
                <View className="flex-row items-center gap-1.5" key={band.key}>
                  <View className={`h-2.5 w-2.5 rounded-sm ${band.className}`} />
                  <Text className="text-xs text-muted" style={NUMERIC}>
                    {band.label} {formatPercent(d[band.key], 0)}
                  </Text>
                </View>
              ) : null,
            )}
          </View>
        </View>
      ) : null}
      {top.map((holder, index) => (
        <Fragment key={holder.address}>
          {index > 0 || d ? <ScanUiDivider /> : null}
          <Pressable
            accessibilityHint="Opens a Wallet X-ray of this holder"
            accessibilityRole="link"
            android_ripple={{ color: '#80808033' }}
            className="min-h-12 flex-row items-center gap-3 px-4 py-2.5"
            onPress={() => router.push({ params: { address: holder.address }, pathname: '/wallet-xray/[address]' })}
          >
            <Text className="w-6 text-sm text-muted" style={NUMERIC}>
              {holder.rank}
            </Text>
            <View className="flex-1">
              <Text className="text-sm text-foreground" style={MONO}>
                {shortAddress(holder.address)}
              </Text>
              {holder.label ? <Text className="text-xs text-muted">{holder.label}</Text> : null}
            </View>
            <Text className="text-base font-medium text-foreground" style={NUMERIC}>
              {formatPercent(toNumber(holder.percentage), 2)}
            </Text>
          </Pressable>
        </Fragment>
      ))}
    </ScanUiSection>
  )
}
