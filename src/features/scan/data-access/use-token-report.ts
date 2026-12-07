import { useQuery } from '@tanstack/react-query'

import { ApiError } from '@/features/api/api-client'
import { buildReport } from '@/features/scan/util/verdict'

import { fetchTokenFacts, TokenNotFoundError } from './fetch-token-facts'

export function useTokenReport(mint: string) {
  return useQuery({
    queryFn: async () => buildReport(await fetchTokenFacts(mint)),
    queryKey: ['token-report', mint],
    // A missing token or a rate limit will not fix itself on an instant retry.
    retry: (failureCount, error) =>
      !(error instanceof TokenNotFoundError) &&
      !(error instanceof ApiError && error.code === 'rate_limited') &&
      failureCount < 1,
    staleTime: 30_000,
  })
}
