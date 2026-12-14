import { useLocalSearchParams } from 'expo-router'

import { PayFeature } from '@/features/pay/pay-feature'

export default function Screen() {
  const { url } = useLocalSearchParams<{ url?: string }>()
  const link = typeof url === 'string' ? url : undefined
  // A new link (another QR code, NFC sticker or shared link) arrives on the same screen: start fresh from it.
  return <PayFeature key={link ?? 'none'} url={link} />
}
