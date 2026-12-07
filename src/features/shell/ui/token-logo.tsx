import { Skeleton } from 'heroui-native/skeleton'
import { useState } from 'react'
import { Image, View } from 'react-native'

import { useRecentRing } from '@/features/scan/data-access/recent-scans'
import { IMAGE_HEADERS, normalizeImageUrl, useTokenIcon } from '@/features/shell/data-access/token-icons'

import { AssayRing } from './assay-ring'
import { Text } from './text'

type Props = {
  uri?: unknown
  symbol: string
  size?: number
  // The token's mint address. When the API sent no picture, the logo is looked up by address.
  mint?: string | null
  // Small number badge on the corner, used for rankings.
  rank?: number
  shape?: 'circle' | 'rounded'
  // A token checked on this phone wears its checks as a ring (the assay ring). Off for sites and stocks.
  seal?: boolean
}

const RANK_COLORS = ['#D97706', '#737373', '#B45309']

function LogoImage({
  mint,
  shape,
  size,
  symbol,
  uri: rawUri,
}: { size: number; symbol: string; shape: 'circle' | 'rounded'; mint?: string | null; uri?: unknown }) {
  // State is tracked per URL, so a logo that arrives after the first render still loads.
  const [loaded, setLoaded] = useState<string | null>(null)
  const [failed, setFailed] = useState<string[]>([])
  // APIs sometimes send an image object, or "missing.png", instead of a URL.
  const supplied = normalizeImageUrl(rawUri)
  // A picture that fails to load is replaced by a lookup by address, when the address is known.
  const given = supplied && !failed.includes(supplied) ? supplied : null
  const looked = useTokenIcon(mint, !given)
  const uri = given ?? looked ?? null
  const resolving = !given && looked === undefined
  const state = resolving ? 'loading' : !uri || failed.includes(uri) ? 'failed' : loaded === uri ? 'ready' : 'loading'
  const radius = { borderRadius: shape === 'circle' ? size / 2 : size * 0.26, height: size, width: size }

  if (state === 'failed') {
    return (
      <View className="items-center justify-center overflow-hidden bg-surface-secondary" style={radius}>
        <Text className="font-semibold text-foreground" style={{ fontSize: size * 0.4 }}>
          {(symbol || '?').trim().slice(0, 1).toUpperCase()}
        </Text>
      </View>
    )
  }
  return (
    <View className="overflow-hidden bg-surface-secondary" style={radius}>
      {state === 'loading' ? <Skeleton className="absolute inset-0" style={radius} variant="pulse" /> : null}
      {uri ? (
        <Image
          accessibilityIgnoresInvertColors
          onError={() => setFailed((list) => (list.includes(uri) ? list : [...list, uri]))}
          onLoad={() => setLoaded(uri)}
          resizeMethod="resize"
          source={{ headers: IMAGE_HEADERS, uri }}
          style={[radius, { opacity: state === 'ready' ? 1 : 0 }]}
        />
      ) : null}
    </View>
  )
}

function ringInner(size: number) {
  const stroke = Math.max(2.5, size * 0.075)
  return size - 2 * (stroke + Math.max(1.5, stroke * 0.55))
}

// Every token, stock and site shows its logo. While the image loads, a pulsing placeholder holds its place; if it
// fails or there is none, the first letter of the symbol stands in.
export function TokenLogo({ mint, rank, seal = true, shape = 'circle', size = 40, symbol, uri }: Props) {
  const ring = useRecentRing(seal && shape === 'circle' ? mint : null)
  return (
    <View style={{ height: size, width: size }}>
      {ring ? (
        <AssayRing ring={ring} size={size}>
          <LogoImage mint={mint} shape={shape} size={ringInner(size)} symbol={symbol} uri={uri} />
        </AssayRing>
      ) : (
        <LogoImage mint={mint} shape={shape} size={size} symbol={symbol} uri={uri} />
      )}
      {rank ? (
        <View
          className="absolute items-center justify-center rounded-full border-2 border-background"
          style={{
            backgroundColor: RANK_COLORS[rank - 1] ?? '#525252',
            bottom: -3,
            height: Math.max(16, size * 0.42),
            minWidth: Math.max(16, size * 0.42),
            paddingHorizontal: 2,
            right: -4,
          }}
        >
          <Text className="text-[10px] font-bold text-white">{rank}</Text>
        </View>
      ) : null}
    </View>
  )
}
