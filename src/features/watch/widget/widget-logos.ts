import { createMMKV } from 'react-native-mmkv'

import { IMAGE_HEADERS, normalizeImageUrl } from '@/features/shell/data-access/token-icons'

// Token logos for home-screen widgets. Android draws a widget outside the app, where some image hosts refuse the
// default client, so the app downloads each logo once (with its own headers) and keeps it on the phone as a small
// data image the widget can always show.

const storage = createMMKV({ id: 'mintseer-widget-logos' })
const MAX_BYTES = 90_000
const RETRY_MS = 12 * 60 * 60 * 1000

export function widgetLogo(mint: string): `data:image${string}` | null {
  const value = storage.getString(`d:${mint}`)
  return value && value.startsWith('data:image') ? (value as `data:image${string}`) : null
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary)
}

// CoinGecko serves several sizes of the same logo; the small one is plenty for a widget.
function smaller(url: string): string {
  return url.replace(/\/(large|standard)\//, '/small/')
}

export async function cacheWidgetLogos(tokens: { mint: string; imageUrl: string | null }[]) {
  await Promise.all(
    tokens.slice(0, 10).map(async ({ imageUrl, mint }) => {
      const url = normalizeImageUrl(imageUrl)
      if (!url || widgetLogo(mint)) return
      const failedAt = storage.getNumber(`f:${mint}`) ?? 0
      if (Date.now() - failedAt < RETRY_MS) return
      try {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 8000)
        const response = await fetch(smaller(url), { headers: IMAGE_HEADERS, signal: controller.signal })
        clearTimeout(timer)
        const type = (response.headers.get('content-type') ?? '').split(';')[0]
        const bytes = new Uint8Array(await response.arrayBuffer())
        if (!response.ok || !/^image\/(png|jpeg|webp|gif)$/.test(type) || bytes.length > MAX_BYTES) throw new Error('skip')
        storage.set(`d:${mint}`, `data:${type};base64,${toBase64(bytes)}`)
      } catch {
        storage.set(`f:${mint}`, Date.now())
      }
    }),
  )
}
