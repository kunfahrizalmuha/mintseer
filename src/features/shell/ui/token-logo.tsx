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

// A token without a picture gets its first letter on a color picked from its name, so two such tokens side by side
// still look different. No green, amber or red: those mean safe, caution and danger in the checks. Every color keeps
// white text readable.
const MONOGRAM_COLORS = ['#2563EB', '#4338CA', '#0E7490', '#475569', '#6D28D9', '#0369A1', '#57534E', '#334155']

function monogramColor(key: string) {
  let hash = 0
  for (let i = 0; i < key.length; i += 1) hash = (hash * 31 + key.charCodeAt(i)) >>> 0
  return MONOGRAM_COLORS[hash % MONOGRAM_COLORS.length]
}

function Monogram({ mint, radius, size, symbol }: { symbol: string; size: number; mint?: string | null; radius: object }) {
  const letter = (symbol || '?').trim().slice(0, 1).toUpperCase() || '?'
  return (
    <View
      className="absolute items-center justify-center"
      style={[radius, { backgroundColor: monogramColor(mint || symbol || '?') }]}
    >
      <Text className="font-semibold" style={{ color: '#FFFFFF', fontSize: size * 0.42 }}>
        {letter}
      </Text>
    </View>
  )
}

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

  // The letter is always underneath, so the spot is never an empty grey circle: not while the picture loads, not
  // when it never arrives. The picture covers it once it has loaded.
  return (
    <View className="overflow-hidden bg-surface-secondary" style={radius}>
      {state !== 'ready' ? <Monogram mint={mint} radius={radius} size={size} symbol={symbol} /> : null}
      {uri && state !== 'failed' ? (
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

// Every token, stock and site shows its logo. While the image loads, and when it fails or there is none, the first
// letter of the symbol stands in on a colored disc.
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
