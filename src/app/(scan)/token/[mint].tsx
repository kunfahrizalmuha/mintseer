import { useLocalSearchParams } from 'expo-router'

import { ScanFeatureReport } from '@/features/scan/scan-feature-report'

export default function TokenCheck() {
  const { mint } = useLocalSearchParams<{ mint: string }>()
  return <ScanFeatureReport mint={typeof mint === 'string' ? mint : ''} />
}
