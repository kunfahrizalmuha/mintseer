import Ionicons from '@expo/vector-icons/Ionicons'
import { Pressable, View } from 'react-native'

import { formatAge, formatPrice, formatSignedPercent, formatUsd } from '@/features/scan/util/format'
import { openLink } from '@/features/scan/ui/scan-ui-section'
import { NUMERIC } from '@/features/scan/ui/scan-ui-tokens'
import { Text } from '@/features/shell/ui/text'
import { TokenLogo } from '@/features/shell/ui/token-logo'
import type { Activity, Holding } from '@/features/wallet/data-access/wallet-chain'
import { WSOL_MINT } from '@/features/wallet/data-access/wallet-chain'

// One way to show a token amount everywhere in the wallet: up to 6 decimals for small amounts, 2 for big ones.
export function formatAmount(amount: number): string {
  const digits = amount >= 1000 ? 2 : amount >= 1 ? 4 : 6
  return amount.toLocaleString('en-US', { maximumFractionDigits: digits })
}

// A token in a wallet: logo, name, how many, what they are worth and the price behind it.
export function HoldingRow({
  holding,
  mask = (t: string) => t,
  note,
  onPress,
  warning,
}: {
  holding: Holding
  onPress: () => void
  mask?: (text: string) => string
  // Right-hand second line, for example "12% of wallet"; defaults to the price and its 24 hour change.
  note?: string
  warning?: string | null
}) {
  const h = holding
  const change = h.change24h
  return (
    <Pressable
      accessibilityLabel={`${h.name}, ${formatAmount(h.amount)} ${h.symbol}, ${h.valueUsd === null ? 'no price' : formatUsd(h.valueUsd)}`}
      accessibilityRole="button"
      android_ripple={{ color: '#80808033' }}
      className="min-h-16 flex-row items-center gap-3 px-4 py-3"
      onPress={onPress}
    >
      <TokenLogo mint={h.mint} size={42} symbol={h.symbol} uri={h.image} />
      <View className="flex-1 gap-0.5">
        <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
          {h.name}
        </Text>
        <Text className="text-sm text-foreground" numberOfLines={1} style={NUMERIC}>
          {mask(`${formatAmount(h.amount)} ${h.symbol}`)}
        </Text>
        {warning ? (
          <View className="flex-row items-center gap-1">
            <Ionicons color="#FBBF24" name="warning" size={12} />
            <Text className="text-xs font-medium text-caution">{warning}</Text>
          </View>
        ) : null}
      </View>
      <View className="items-end gap-0.5">
        <Text className="text-base font-semibold text-foreground" style={NUMERIC}>
          {h.valueUsd === null ? 'No price' : mask(formatUsd(h.valueUsd))}
        </Text>
        {note ? (
          <Text className="text-xs text-muted" style={NUMERIC}>
            {note}
          </Text>
        ) : (
          <Text
            className={`text-xs ${change === null ? 'text-muted' : change >= 0 ? 'text-pass' : 'text-fail'}`}
            style={NUMERIC}
          >
            {h.priceUsd === null ? '' : formatPrice(h.priceUsd)}
            {change === null ? '' : ` ${formatSignedPercent(change)}`}
          </Text>
        )}
      </View>
    </Pressable>
  )
}

const SOL_TOKEN = { image: null, mint: WSOL_MINT, name: 'Solana', symbol: 'SOL' }

// One transaction in plain words: "Bought PUNCH, 73.23 PUNCH for 0.004 SOL, 5 min ago", with the token's logo.
export function ActivityRow({ activity, mask = (t: string) => t }: { activity: Activity; mask?: (text: string) => string }) {
  const a = activity
  const sol = `${formatAmount(a.sol)} SOL`
  const tok = a.token ? `${formatAmount(a.token.amount)} ${a.token.symbol}` : sol
  const when = a.time ? `${formatAge(new Date(a.time * 1000).toISOString())} ago` : ''
  const logo = a.token ?? SOL_TOKEN

  let title = 'Other activity'
  let detail = 'Tap to see it on Solscan'
  let amount = ''
  let tone: 'pass' | 'fail' | 'muted' = 'muted'
  switch (a.kind) {
    case 'buy':
      title = `Bought ${a.token?.symbol}`
      detail = `${tok} for ${sol}`
      amount = `+${tok}`
      tone = 'pass'
      break
    case 'sell':
      title = `Sold ${a.token?.symbol}`
      detail = `${tok} for ${sol}`
      amount = `-${tok}`
      tone = 'fail'
      break
    case 'swap':
      title = `Swapped ${a.other?.symbol} for ${a.token?.symbol}`
      detail = `${formatAmount(a.other?.amount ?? 0)} ${a.other?.symbol} for ${tok}`
      amount = `+${tok}`
      tone = 'pass'
      break
    case 'receive':
      title = `Received ${a.token ? a.token.symbol : 'SOL'}`
      detail = tok
      amount = `+${tok}`
      tone = 'pass'
      break
    case 'send':
      title = `Sent ${a.token ? a.token.symbol : 'SOL'}`
      detail = tok
      amount = `-${tok}`
      tone = 'fail'
      break
    case 'failed':
      title = 'Failed transaction'
      detail = `Nothing moved; the network fee was ${formatAmount(a.fee)} SOL`
      break
  }
  const toneClass = tone === 'pass' ? 'text-pass' : tone === 'fail' ? 'text-fail' : 'text-muted'

  return (
    <Pressable
      accessibilityHint="Opens it on Solscan"
      accessibilityLabel={`${title}. ${detail}. ${when}`}
      accessibilityRole="link"
      android_ripple={{ color: '#80808033' }}
      className="min-h-16 flex-row items-center gap-3 px-4 py-3"
      onPress={() => openLink(`https://solscan.io/tx/${a.signature}`)}
    >
      <View>
        <TokenLogo mint={logo.mint} size={40} symbol={logo.symbol} uri={logo.image} />
        {a.kind === 'failed' ? (
          <View className="absolute -right-1 -bottom-1 h-5 w-5 items-center justify-center rounded-full bg-fail">
            <Ionicons color="#0B0C0F" name="close" size={13} />
          </View>
        ) : null}
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
          {title}
        </Text>
        <Text className="text-xs leading-4 text-muted" numberOfLines={2} style={NUMERIC}>
          {mask(detail)}
          {when ? `, ${when}` : ''}
        </Text>
      </View>
      <View className="max-w-[40%] items-end gap-0.5">
        {amount ? (
          <Text className={`text-sm font-semibold ${toneClass}`} numberOfLines={1} style={NUMERIC}>
            {mask(amount)}
          </Text>
        ) : null}
        {a.valueUsd !== null ? (
          <Text className="text-xs text-muted" style={NUMERIC}>
            {mask(formatUsd(a.valueUsd))}
          </Text>
        ) : null}
      </View>
    </Pressable>
  )
}
