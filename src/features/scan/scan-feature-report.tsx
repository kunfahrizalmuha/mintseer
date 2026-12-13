import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import { type ComponentRef, useEffect, useRef, useState } from 'react'
import { RefreshControl, ScrollView, View } from 'react-native'
import { ApiError } from '@/features/api/api-client'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { TokenNotFoundError } from '@/features/scan/data-access/fetch-token-facts'
import { getRecentScan, rememberScan } from '@/features/scan/data-access/recent-scans'
import { logEvent } from '@/features/settings/data-access/app-store'
import { useTokenReport } from '@/features/scan/data-access/use-token-report'
import { isSolanaAddress } from '@/features/scan/util/parse-scan-input'

import { FadeInItem, ZoomInItem } from '@/features/shell/ui/motion'

import { ScanUiActions, ScanUiSinceLastCheck } from './ui/scan-ui-actions'
import { ScanUiChart } from './ui/scan-ui-chart'
import { ScanUiChecks } from './ui/scan-ui-checks'
import { ScanUiHolders } from './ui/scan-ui-holders'
import { ScanUiJumpBar } from './ui/scan-ui-jump-bar'
import { revealSection } from './ui/scan-ui-section'
import { ScanUiMarket } from './ui/scan-ui-market'
import { ScanUiAttribution, ScanUiLinks, ScanUiPools } from './ui/scan-ui-pools-links'
import { ScanUiReportSkeleton } from './ui/scan-ui-skeleton'
import { ScanUiTrades } from './ui/scan-ui-trades'
import { ScanUiTokenHeader, ScanUiVerdict } from './ui/scan-ui-verdict'
import { IconButton } from '@/features/shell/ui/icon-button'
import { encodeRing } from '@/features/shell/ui/assay-ring'
import { Text } from '@/features/shell/ui/text'

function ScanUiProblem({ message, onRetry, title }: { title: string; message: string; onRetry?: () => void }) {
  const router = useRouter()
  return (
    <View
      accessibilityLiveRegion="polite"
      className="gap-4 rounded-3xl bg-surface p-4"
    >
      <Text accessibilityRole="header" className="text-[19px] font-semibold text-foreground">
        {title}
      </Text>
      <Text className="text-base leading-6 text-muted">{message}</Text>
      <View className="flex-row gap-3">
        {onRetry ? <IconButton className="flex-1" onPress={onRetry} icon="refresh" label="Try again" /> : null}
        <IconButton
          className="flex-1"
          onPress={() => router.back()}
          variant="secondary"
          icon="arrow-back"
          label="Check another token"
        />
      </View>
    </View>
  )
}

function problemFor(error: unknown): { title: string; message: string; canRetry: boolean } {
  if (error instanceof TokenNotFoundError) return { canRetry: false, message: error.message, title: 'Token not found' }
  if (error instanceof ApiError) return { canRetry: true, message: error.message, title: 'Could not finish the check' }
  return {
    canRetry: true,
    message: 'Something went wrong while checking this token. Try again.',
    title: 'Could not finish the check',
  }
}

const HAPTIC = {
  Critical: Haptics.NotificationFeedbackType.Error,
  High: Haptics.NotificationFeedbackType.Error,
  Low: Haptics.NotificationFeedbackType.Success,
  Moderate: Haptics.NotificationFeedbackType.Warning,
} as const

export function ScanFeatureReport({ mint }: { mint: string }) {
  const valid = isSolanaAddress(mint)
  const { tintColor } = useTheme()
  const report = useTokenReport(valid ? mint : '')
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null)
  const checksY = useRef(0)
  const announced = useRef(0)
  // Where each section starts, for the jump buttons under the verdict.
  const sectionY = useRef<Record<string, number>>({})
  const jump = (key: string) => {
    // A hidden section is opened first, then the screen scrolls to its title.
    revealSection(key)
    setTimeout(() => scrollRef.current?.scrollTo({ animated: true, y: Math.max(0, (sectionY.current[key] ?? 0) - 8) }), 60)
  }
  // The previous check, read once before this one overwrites it. Checks from the last minute are not shown.
  const [previous] = useState(() => {
    const scan = getRecentScan(mint)
    return scan && Date.now() - scan.scannedAt > 60_000 ? scan : undefined
  })

  useEffect(() => {
    const data = report.data
    if (!data || announced.current === report.dataUpdatedAt) return
    announced.current = report.dataUpdatedAt
    void Haptics.notificationAsync(HAPTIC[data.score.level]).catch(() => undefined)
    logEvent(
      'scan',
      'Checked ' + data.facts.symbol,
      data.verdict.word + ', ' + data.score.level + ' risk ' + data.score.score + '/100',
    )
    rememberScan({
      imageUrl: data.facts.imageUrl,
      level: data.score.level,
      mint: data.facts.mint,
      name: data.facts.name,
      scannedAt: Date.now(),
      holders: data.facts.holders.count,
      liquidityUsd: data.facts.liquidityUsd,
      priceUsd: data.facts.priceUsd,
      ring: encodeRing([...data.checks].sort((a, b) => b.weight - a.weight).map((check) => check.status)),
      score: data.score.score,
      symbol: data.facts.symbol,
    })
  }, [report.data, report.dataUpdatedAt])

  let body
  if (!valid) {
    body = (
      <ScanUiProblem
        message="This is not a Solana token address. Check what you pasted or scanned."
        title="Not a token address"
      />
    )
  } else if (report.isPending) {
    body = <ScanUiReportSkeleton mint={mint} />
  } else if (report.isError) {
    const problem = problemFor(report.error)
    body = (
      <ScanUiProblem
        message={problem.message}
        onRetry={problem.canRetry ? () => void report.refetch() : undefined}
        title={problem.title}
      />
    )
  } else {
    const data = report.data
    body = (
      <>
        <FadeInItem index={0}>
          <ScanUiTokenHeader report={data} />
        </FadeInItem>
        <ZoomInItem>
          <ScanUiVerdict
            onStripPress={() => scrollRef.current?.scrollTo({ animated: true, y: Math.max(0, checksY.current - 8) })}
            report={data}
          />
        </ZoomInItem>
        <ScanUiJumpBar onJump={jump} />
        <View onLayout={(event) => {
            sectionY.current.chart = event.nativeEvent.layout.y
          }}>
          <FadeInItem index={1}>
            <ScanUiChart facts={data.facts} />
          </FadeInItem>
        </View>
        <FadeInItem index={2}>
          <ScanUiActions report={data} />
        </FadeInItem>
        {previous ? (
          <FadeInItem index={3}>
            <ScanUiSinceLastCheck previous={previous} report={data} />
          </FadeInItem>
        ) : null}
        <View onLayout={(event) => {
            sectionY.current.market = event.nativeEvent.layout.y
          }}>
          <FadeInItem index={4}>
            <ScanUiMarket facts={data.facts} />
          </FadeInItem>
        </View>
        <View onLayout={(event) => {
            sectionY.current.trades = event.nativeEvent.layout.y
          }}>
          <FadeInItem index={5}>
            <ScanUiTrades facts={data.facts} />
          </FadeInItem>
        </View>
        <View
          onLayout={(event) => {
            checksY.current = event.nativeEvent.layout.y
            sectionY.current.checks = event.nativeEvent.layout.y
          }}
        >
          <FadeInItem index={5}>
            <ScanUiChecks checks={data.checks} />
          </FadeInItem>
        </View>
        <View onLayout={(event) => {
            sectionY.current.holders = event.nativeEvent.layout.y
          }}>
          <FadeInItem index={6}>
            <ScanUiHolders facts={data.facts} />
          </FadeInItem>
        </View>
        <View onLayout={(event) => {
            sectionY.current.pools = event.nativeEvent.layout.y
          }}>
          <FadeInItem index={7}>
            <ScanUiPools facts={data.facts} />
          </FadeInItem>
        </View>
        <View onLayout={(event) => {
            sectionY.current.links = event.nativeEvent.layout.y
          }}>
          <FadeInItem index={8}>
            <ScanUiLinks facts={data.facts} />
          </FadeInItem>
        </View>
        <ScanUiAttribution facts={data.facts} />
      </>
    )
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-6 px-4 pt-4 pb-10"
      ref={scrollRef}
      refreshControl={
        valid && report.data ? (
          <RefreshControl
            colors={[tintColor]}
            onRefresh={() => void report.refetch()}
            refreshing={report.isRefetching}
          />
        ) : undefined
      }
    >
      {body}
    </ScrollView>
  )
}
