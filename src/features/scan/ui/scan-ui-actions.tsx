import * as Haptics from 'expo-haptics'
import { type Href, useRouter } from 'expo-router'
import { useState } from 'react'
import { Share, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'

import type { RecentScan } from '@/features/scan/data-access/recent-scans'
import { formatAge, formatSignedPercent } from '@/features/scan/util/format'
import type { TokenReport } from '@/features/scan/util/verdict'
import { logEvent } from '@/features/settings/data-access/app-store'
import { requestAlertPermission } from '@/features/watch/data-access/alerts'
import { registerWatchCheck } from '@/features/watch/data-access/background-check'
import {
  addWatch,
  canWatchMore,
  FREE_WATCH_LIMIT,
  removeWatch,
  useIsWatched,
} from '@/features/watch/data-access/watchlist-store'
import { updateWatchlistWidget } from '@/features/watch/widget/widget-task-handler'

import { IconButton } from '@/features/shell/ui/icon-button'
import { FadeInItem } from '@/features/shell/ui/motion'

import { NUMERIC } from './scan-ui-tokens'
import { Text } from '@/features/shell/ui/text'

export function ScanUiActions({ report }: { report: TokenReport }) {
  const f = report.facts
  const router = useRouter()
  const watched = useIsWatched(f.mint)
  const [note, setNote] = useState<string | null>(null)
  const [showQr, setShowQr] = useState(false)

  const toggleWatch = async () => {
    if (watched) {
      removeWatch(f.mint)
      logEvent('watch', 'Stopped watching ' + f.symbol)
      setNote(null)
      void updateWatchlistWidget()
      return
    }
    if (!canWatchMore()) {
      setNote(
        `Free watchlists hold ${FREE_WATCH_LIMIT} tokens. Connect a Seeker with its Genesis Token to watch without a limit.`,
      )
      return
    }
    const mintActive = f.security.mintAuthority === 'active'
    const freezeActive = f.security.freezeAuthority === 'active'
    addWatch({
      addedAt: Date.now(),
      alertBase: { freezeActive, liquidityUsd: f.liquidityUsd, mintActive, priceUsd: f.priceUsd },
      imageUrl: f.imageUrl,
      last: {
        change24h: f.mainPool?.change.h24 ?? null,
        liquidityUsd: f.liquidityUsd,
        priceUsd: f.priceUsd,
        updatedAt: Date.now(),
      },
      level: report.score.level,
      mint: f.mint,
      name: f.name,
      score: report.score.score,
      symbol: f.symbol,
    })
    logEvent('watch', 'Watching ' + f.symbol, report.score.level + ' risk ' + report.score.score + '/100')
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
    void updateWatchlistWidget()
    const allowed = await requestAlertPermission().catch(() => false)
    await registerWatchCheck().catch(() => false)
    setNote(
      allowed
        ? `Watching ${f.symbol}. You get an alert if the price moves 10%, pool money drops 25%, or minting or freezing is switched on.`
        : `Watching ${f.symbol}. Alerts are off: allow notifications for Mintseer in Android settings to get them.`,
    )
  }

  const share = () =>
    void Share.share({
      message: `Mintseer check: ${f.name} (${f.symbol}) ${report.verdict.word}, ${report.score.level} risk ${report.score.score}/100. ${report.verdict.headline}\nToken: ${f.mint}\nData provided by CoinGecko.`,
    })

  return (
    <View className="gap-3">
      <View className="flex-row gap-3">
        <IconButton
          className="flex-1"
          icon="arrow-down-circle-outline"
          label="Buy"
          onPress={() => router.push({ params: { mint: f.mint, side: 'buy' }, pathname: '/trade/[mint]' })}
        />
        <IconButton
          className="flex-1"
          icon="arrow-up-circle-outline"
          label="Sell"
          onPress={() => router.push({ params: { mint: f.mint, side: 'sell' }, pathname: '/trade/[mint]' })}
          variant="danger-soft"
        />
      </View>
      <View className="flex-row gap-3">
        <IconButton
          className="flex-1"
          icon={watched ? 'eye' : 'eye-outline'}
          label={watched ? 'Watching' : 'Watch'}
          onPress={() => void toggleWatch()}
          variant={watched ? 'tertiary' : 'secondary'}
        />
        <IconButton className="flex-1" icon="share-social-outline" label="Share" onPress={share} variant="secondary" />
        <IconButton
          icon="qr-code-outline"
          label="QR"
          onPress={() => setShowQr((v) => !v)}
          variant={showQr ? 'tertiary' : 'secondary'}
        />
      </View>
      {showQr ? (
        <FadeInItem className="items-center gap-3 rounded-3xl bg-surface p-5">
          <View className="rounded-xl bg-white p-3">
            <QRCode backgroundColor="#FFFFFF" color="#0A0A0A" size={180} value={f.mint} />
          </View>
          <Text className="text-center text-sm leading-5 text-muted">
            Let a friend scan this with Mintseer (or any Solana wallet) to check {f.symbol} on their phone.
          </Text>
        </FadeInItem>
      ) : null}
      {note ? (
        <View accessibilityLiveRegion="polite" className="gap-2">
          <Text className="text-sm leading-5 text-muted">{note}</Text>
          {watched ? (
            <Text className="text-sm text-brand" onPress={() => router.navigate('/watch' as Href)}>
              Open watchlist
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

function delta(now: number | null | undefined, before: number | null | undefined): string | null {
  if (now == null || before == null || before === 0) return null
  return formatSignedPercent(((now - before) / before) * 100)
}

export function ScanUiSinceLastCheck({ previous, report }: { previous: RecentScan; report: TokenReport }) {
  const f = report.facts
  const rows = [
    { label: 'Price', value: delta(f.priceUsd, previous.priceUsd) },
    { label: 'Money in pools', value: delta(f.liquidityUsd, previous.liquidityUsd) },
    { label: 'Holders', value: delta(f.holders.count, previous.holders) },
    {
      label: 'Risk score',
      value:
        previous.score === report.score.score
          ? `${report.score.score}, unchanged`
          : `${previous.score} to ${report.score.score}`,
    },
  ].filter((row): row is { label: string; value: string } => Boolean(row.value))

  return (
    <View className="gap-2 rounded-3xl bg-surface p-4">
      <Text className="text-base font-semibold text-foreground">
        Since your last check {formatAge(new Date(previous.scannedAt).toISOString())} ago
      </Text>
      {previous.level !== report.score.level ? (
        <Text className="text-sm font-medium text-caution">
          Risk level changed from {previous.level} to {report.score.level}.
        </Text>
      ) : null}
      {rows.map((row) => (
        <View className="flex-row justify-between" key={row.label}>
          <Text className="text-sm text-muted">{row.label}</Text>
          <Text className="text-sm font-medium text-foreground" style={NUMERIC}>
            {row.value}
          </Text>
        </View>
      ))}
    </View>
  )
}
