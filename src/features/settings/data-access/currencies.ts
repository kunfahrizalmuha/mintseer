import { useQuery } from '@tanstack/react-query'

import { apiGet } from '@/features/api/api-client'

export type Currency = { code: string; name: string; perUsd: number }

type RatesDoc = { rates?: Record<string, { name: string; unit: string; value: number; type: string }> }

// CoinGecko publishes every rate against BTC. One unit of USD in currency X is rate(X) / rate(USD).
export async function fetchCurrencies(): Promise<Currency[]> {
  const doc = await apiGet<RatesDoc>('/v1/cg/exchange_rates')
  const rates = doc?.rates ?? {}
  const usd = rates.usd?.value
  if (!usd) return [{ code: 'usd', name: 'US Dollar', perUsd: 1 }]
  return Object.entries(rates)
    .filter(([, r]) => r.type === 'fiat')
    .map(([code, r]) => ({ code, name: r.name, perUsd: r.value / usd }))
    .sort((a, b) => (a.code === 'usd' ? -1 : b.code === 'usd' ? 1 : a.name.localeCompare(b.name)))
}

export function useCurrencies() {
  return useQuery({ queryFn: fetchCurrencies, queryKey: ['currencies'], staleTime: 10 * 60_000 })
}
