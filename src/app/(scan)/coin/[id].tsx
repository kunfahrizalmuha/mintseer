import { useLocalSearchParams } from 'expo-router'

import { CoinScreen } from '@/features/discover/asset-screens'

export default function Coin() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <CoinScreen id={typeof id === 'string' ? id : ''} />
}
