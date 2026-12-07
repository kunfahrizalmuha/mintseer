import { useLocalSearchParams } from 'expo-router'

import { XrayFeature } from '@/features/xray/xray-feature'

export default function WalletXray() {
  const { address } = useLocalSearchParams<{ address: string }>()
  return <XrayFeature address={typeof address === 'string' ? address : ''} />
}
