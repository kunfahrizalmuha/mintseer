import Ionicons from '@expo/vector-icons/Ionicons'
import { type BarcodeScanningResult, CameraView, useCameraPermissions } from 'expo-camera'
import * as Haptics from 'expo-haptics'
import { type Href, useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { isPaymentLink } from '@/features/pay/data-access/solana-pay'
import { parseScanInput } from '@/features/scan/util/parse-scan-input'
import { askPermission } from '@/features/shell/data-access/permissions'
import { Text } from '@/features/shell/ui/text'

function CloseButton() {
  const router = useRouter()
  return (
    <Pressable
      accessibilityLabel="Close camera"
      accessibilityRole="button"
      className="h-12 w-12 items-center justify-center rounded-full bg-black/60"
      onPress={() => router.back()}
    >
      <Ionicons color="#FFFFFF" name="close" size={26} />
    </Pressable>
  )
}

export function ScanFeatureCamera() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const [permission, requestPermission, getPermission] = useCameraPermissions()
  const [message, setMessage] = useState<string | null>(null)
  const handled = useRef(false)

  // Coming back from Android settings, where the camera may have just been allowed.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void getPermission()
    })
    return () => sub.remove()
  }, [getPermission])

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => {
      setMessage(null)
      handled.current = false
    }, 2500)
    return () => clearTimeout(timer)
  }, [message])

  const onScanned = useCallback(
    ({ data }: BarcodeScanningResult) => {
      if (handled.current) return
      handled.current = true
      // A shop's payment QR code (Solana Pay in USDC) opens Pay; any other code is read as a token, as before.
      if (isPaymentLink(data)) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
        router.replace(`/wallet/pay?url=${encodeURIComponent(data.trim())}` as Href)
        return
      }
      const parsed = parseScanInput(data)
      if (parsed.ok) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
        router.replace({ params: { mint: parsed.mint }, pathname: '/token/[mint]' })
      } else {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined)
        setMessage('This QR code has no Solana token address or payment. Try another one.')
      }
    },
    [router],
  )

  if (!permission) {
    return <View className="flex-1 bg-black" />
  }

  if (!permission.granted) {
    return (
      <View className="flex-1 justify-center gap-4 bg-background px-6" style={{ paddingTop: insets.top }}>
        <Text accessibilityRole="header" className="text-[23px] font-semibold text-foreground">
          Camera access needed
        </Text>
        <Text className="text-base leading-6 text-muted">
          Mintseer uses the camera only to read token QR codes. Nothing is recorded or uploaded.
        </Text>
        <Button
          onPress={() =>
            void askPermission({
              request: requestPermission,
              settingsBody:
                'Android is no longer showing the camera prompt for Mintseer. Open settings, tap Permissions, then Camera, and allow it.',
              settingsTitle: 'Allow the camera',
            })
          }
          size="lg"
        >
          Allow camera
        </Button>
        <Button onPress={() => router.back()} size="lg" variant="secondary">
          Paste an address instead
        </Button>
      </View>
    )
  }

  return (
    <View className="flex-1 bg-black">
      <CameraView
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        facing="back"
        onBarcodeScanned={onScanned}
        style={{ flex: 1 }}
      />
      <View
        className="absolute inset-0 justify-between"
        pointerEvents="box-none"
        style={{ paddingBottom: insets.bottom + 24, paddingTop: insets.top + 8 }}
      >
        <View className="flex-row justify-end px-4" pointerEvents="box-none">
          <CloseButton />
        </View>
        <View className="items-center" pointerEvents="none">
          <View className="h-64 w-64 rounded-xl border-2 border-white/90" />
        </View>
        <View className="mx-6 gap-1 rounded-xl bg-black/70 px-4 py-3" pointerEvents="none">
          <Text accessibilityLiveRegion="polite" className="text-center text-base font-medium text-white">
            {message ?? 'Point the camera at a token QR code'}
          </Text>
          {message ? null : (
            <Text className="text-center text-sm text-neutral-300">Solana Pay codes and explorer links work too.</Text>
          )}
        </View>
      </View>
    </View>
  )
}
