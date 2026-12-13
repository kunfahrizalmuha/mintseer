import Ionicons from '@expo/vector-icons/Ionicons'
import { View } from 'react-native'

import { openLink } from '@/features/scan/ui/scan-ui-section'
import { MONO } from '@/features/scan/ui/scan-ui-tokens'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ActionButton, CloseButton } from '@/features/shell/ui/action-button'
import { Popup } from '@/features/shell/ui/sheet'
import { Text } from '@/features/shell/ui/text'

export type SwapDone = {
  side: 'buy' | 'sell'
  symbol: string
  // What left the wallet and roughly what came in, already formatted ("0.004 SOL", "73.23 Punch").
  paid: string
  got: string
  signature: string
  // False when Solana had not confirmed it yet when the wait ran out: it was sent, the result is still coming.
  confirmed: boolean
}

// The moment after a swap: what happened in one sentence, the proof on Solscan, and the three things people do
// next. After a buy: watch the price, see it in the wallet, or sell. After a sell: the wallet, the chart, buy again.
export function TradeUiDone({
  done,
  onChart,
  onClose,
  onSwitchSide,
  onWallet,
}: {
  done: SwapDone | null
  onClose: () => void
  onChart: () => void
  onWallet: () => void
  onSwitchSide: () => void
}) {
  const { mutedColor } = useTheme()
  if (!done) return null
  const bought = done.side === 'buy'
  const title = done.confirmed ? (bought ? `You bought ${done.symbol}` : `You sold ${done.symbol}`) : 'Swap sent'
  const body = bought
    ? `You paid ${done.paid} for about ${done.got}.`
    : `You sold ${done.paid} for about ${done.got}.`

  return (
    <Popup onClose={onClose} open>
      <View className="gap-4 p-5">
        <View className="flex-row items-start justify-between">
          <View className={`h-14 w-14 items-center justify-center rounded-full ${done.confirmed ? 'bg-pass/15' : 'bg-surface-secondary'}`}>
            {done.confirmed ? (
              <Ionicons color="#34D399" name="checkmark-circle" size={32} />
            ) : (
              <Ionicons color={mutedColor} name="time-outline" size={30} />
            )}
          </View>
          <CloseButton onPress={onClose} />
        </View>

        <View className="gap-1.5">
          <Text accessibilityRole="header" className="text-xl font-semibold text-foreground">
            {title}
          </Text>
          <Text className="text-base leading-6 text-muted">
            {body}{' '}
            {done.confirmed
              ? 'Solana confirmed it.'
              : 'Solana is still confirming it. Check Solscan in a moment before you trade it again.'}
          </Text>
          <Text
            accessibilityRole="link"
            className="text-sm text-brand"
            onPress={() => openLink(`https://solscan.io/tx/${done.signature}`)}
            style={MONO}
          >
            View on Solscan
          </Text>
        </View>

        <View className="gap-3">
          {bought ? (
            <>
              <ActionButton icon="trending-up" label="See the price chart" onPress={onChart} />
              <ActionButton icon="wallet-outline" label="Open my wallet" onPress={onWallet} tone="soft" />
              <ActionButton
                icon="swap-horizontal"
                label={`Sell ${done.symbol}`}
                onPress={onSwitchSide}
                tone="outline"
              />
            </>
          ) : (
            <>
              <ActionButton icon="wallet-outline" label="Open my wallet" onPress={onWallet} />
              <ActionButton icon="trending-up" label="See the price chart" onPress={onChart} tone="soft" />
              <ActionButton
                icon="swap-horizontal"
                label={`Buy ${done.symbol} again`}
                onPress={onSwitchSide}
                tone="outline"
              />
            </>
          )}
        </View>
      </View>
    </Popup>
  )
}
