import { useLocalSearchParams } from 'expo-router'

import { TradeFeature } from '@/features/trade/trade-feature'

export default function Trade() {
  const { mint, side } = useLocalSearchParams<{ mint: string; side?: string }>()
  return <TradeFeature initialSide={side === 'sell' ? 'sell' : 'buy'} mint={typeof mint === 'string' ? mint : ''} />
}
