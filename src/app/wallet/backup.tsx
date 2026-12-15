import { useLocalSearchParams } from 'expo-router'

import { BackupWalletFeature } from '@/features/wallet/wallet-setup'

export default function Screen() {
  const { address } = useLocalSearchParams<{ address?: string }>()
  return <BackupWalletFeature address={typeof address === 'string' ? address : ''} />
}
