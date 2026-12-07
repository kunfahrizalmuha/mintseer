import { Skeleton } from 'heroui-native/skeleton'
import { View } from 'react-native'
import { Text } from '@/features/shell/ui/text'
// Mirrors the report layout so nothing jumps when the data arrives (DESIGN.md: skeletons, never a blank screen).
export function ScanUiReportSkeleton() {
  return (
    <View accessibilityLabel="Checking the token" accessibilityRole="progressbar" accessible className="gap-6">
      <View className="flex-row items-center gap-3">
        <Skeleton className="h-12 w-12 rounded-full" />
        <View className="flex-1 gap-2">
          <Skeleton className="h-6 w-44 rounded-md" />
          <Skeleton className="h-4 w-28 rounded-md" />
        </View>
      </View>
      <View className="gap-4 rounded-3xl bg-surface p-4">
        <Skeleton className="h-9 w-40 rounded-md" />
        <Skeleton className="h-4 w-full rounded-md" />
        <View className="h-3 flex-row gap-[3px]">
          {Array.from({ length: 19 }, (_, i) => (
            <Skeleton className="h-3 flex-1 rounded-[3px]" key={i} />
          ))}
        </View>
        <Text className="text-sm text-muted">
          Reading the token on Solana, CoinGecko and Jupiter. This takes a few seconds.
        </Text>
      </View>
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
