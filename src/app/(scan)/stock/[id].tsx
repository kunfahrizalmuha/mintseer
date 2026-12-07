import { useLocalSearchParams } from 'expo-router'

import { StockScreen } from '@/features/discover/asset-screens'

export default function Stock() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <StockScreen id={typeof id === 'string' ? id : ''} />
}
