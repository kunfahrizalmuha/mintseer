import { Skeleton } from 'heroui-native/skeleton'
import { View } from 'react-native'

import { tokenProgressKey } from '@/features/scan/data-access/fetch-token-facts'
import { useLoadProgress } from '@/features/shell/data-access/load-progress'
import { type LoadingStep, LoadingSteps } from '@/features/shell/ui/loading-steps'

// The parts of the check, in the order a person cares about them. They all run at once; each ticks off as it lands.
const STEPS: { key: string; label: string }[] = [
  { key: 'market', label: 'Price and market data' },
  { key: 'chain', label: 'Mint and freeze rules on Solana' },
  { key: 'jupiter', label: 'Trial buy and sell on Jupiter' },
  { key: 'holders', label: 'Who holds it' },
  { key: 'pools', label: 'Pools and recent trades' },
  { key: 'names', label: 'Copycat tokens with the same name' },
]

// Mirrors the report layout so nothing jumps when the data arrives (DESIGN.md: skeletons, never a blank screen),
// with a live list of what is still being read.
export function ScanUiReportSkeleton({ mint }: { mint: string }) {
  const { done } = useLoadProgress(tokenProgressKey(mint))
  const steps: LoadingStep[] = STEPS.map(({ key, label }) => ({
    label,
    // The name search needs the token's name first.
    state: done.includes(key) ? 'done' : key === 'names' && !done.includes('market') ? 'waiting' : 'working',
  }))
  return (
    <View className="gap-6">
      <View className="flex-row items-center gap-3">
        <Skeleton className="h-12 w-12 rounded-full" />
        <View className="flex-1 gap-2">
          <Skeleton className="h-6 w-44 rounded-md" />
          <Skeleton className="h-4 w-28 rounded-md" />
        </View>
      </View>
      <LoadingSteps note="Still working. A brand new or busy token can take a little longer." steps={steps} title="Checking this token" />
      <View className="gap-3">
        <Skeleton className="h-5 w-24 rounded-md" />
        <View className="gap-3 rounded-3xl bg-surface p-4">
          <Skeleton className="h-9 w-36 rounded-md" />
          {Array.from({ length: 4 }, (_, i) => (
            <View className="flex-row justify-between" key={i}>
              <Skeleton className="h-4 w-32 rounded-md" />
              <Skeleton className="h-4 w-20 rounded-md" />
            </View>
          ))}
        </View>
      </View>
    </View>
  )
}
