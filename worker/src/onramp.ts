import { errorResponse } from './http'

// Buy crypto with a card, a bank transfer or local payment methods, through a licensed on-ramp partner. The
// partner keys live only here, on the server; the app asks which partners are switched on and gets back a ready
// link that opens the partner's own checkout, with the wallet address filled in. Nothing is bought by Mintseer.
//
// Switch a partner on by setting its keys on both hosts (wrangler secret put ... and the Pages variables):
//   MoonPay: MOONPAY_PUBLISHABLE_KEY (pk_live_...) and MOONPAY_SECRET_KEY (sk_live_..., signs every link)
//   Ramp:    RAMP_HOST_API_KEY (from the Ramp dashboard)
// Both need a partner account with the provider; neither works without one.

type OnrampEnv = { MOONPAY_PUBLISHABLE_KEY?: string; MOONPAY_SECRET_KEY?: string; RAMP_HOST_API_KEY?: string }

const SOL_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const ASSETS: Record<string, { moonpay: string; ramp: string }> = {
  sol: { moonpay: 'sol', ramp: 'SOLANA_SOL' },
  usdc: { moonpay: 'usdc_sol', ramp: 'SOLANA_USDC' },
}
const LOGO = 'https://kunfahrizalmuha.github.io/mintseer/icon-512.png'
const JSON_HEADERS = { 'cache-control': 'no-store', 'content-type': 'application/json; charset=utf-8' }

export function onrampProviders(env: OnrampEnv): string[] {
  const list: string[] = []
  if (env.MOONPAY_PUBLISHABLE_KEY && env.MOONPAY_SECRET_KEY) list.push('moonpay')
  if (env.RAMP_HOST_API_KEY) list.push('ramp')
  return list
}

export function onrampProvidersResponse(env: OnrampEnv): Response {
  return new Response(JSON.stringify({ providers: onrampProviders(env) }), { headers: JSON_HEADERS })
}

// MoonPay asks for an HMAC-SHA256 of the query string (with its "?"), base64, made with the secret key.
async function moonpaySignature(query: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { hash: 'SHA-256', name: 'HMAC' },
    false,
    ['sign'],
  )
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(query)))
  let binary = ''
  for (const b of mac) binary += String.fromCharCode(b)
  return btoa(binary)
}

export async function onrampUrlResponse(query: URLSearchParams, env: OnrampEnv): Promise<Response> {
  const provider = query.get('provider') ?? ''
  const address = query.get('address') ?? ''
  const asset = ASSETS[query.get('asset') ?? 'sol']
  const fiat = (query.get('fiat') ?? 'usd').toLowerCase()
  const amountText = query.get('amount')
  const amount = amountText ? Number(amountText) : null
  if (!onrampProviders(env).includes(provider)) return errorResponse(404, 'provider_not_enabled')
  if (!SOL_ADDRESS.test(address) || !asset || !/^[a-z]{3}$/.test(fiat)) return errorResponse(400, 'invalid_query')
  if (amount !== null && !(amount > 0 && amount < 100_000_000)) return errorResponse(400, 'invalid_query')

  let url: string
  if (provider === 'moonpay') {
    const params = new URLSearchParams({
      apiKey: env.MOONPAY_PUBLISHABLE_KEY!,
      baseCurrencyCode: fiat,
      colorCode: '#3D8BFF',
      currencyCode: asset.moonpay,
      theme: 'dark',
      walletAddress: address,
    })
    if (amount !== null) params.set('baseCurrencyAmount', String(amount))
    const search = `?${params.toString()}`
    url = `https://buy.moonpay.com${search}&signature=${encodeURIComponent(await moonpaySignature(search, env.MOONPAY_SECRET_KEY!))}`
  } else {
    const params = new URLSearchParams({
      enabledCryptoAssets: asset.ramp,
      fiatCurrency: fiat.toUpperCase(),
      hostApiKey: env.RAMP_HOST_API_KEY!,
      hostAppName: 'Mintseer',
      hostLogoUrl: LOGO,
      userAddress: address,
      variant: 'mobile',
    })
    if (amount !== null) params.set('fiatValue', String(amount))
    url = `https://app.ramp.network/?${params.toString()}`
  }
  return new Response(JSON.stringify({ provider, url }), { headers: JSON_HEADERS })
}
