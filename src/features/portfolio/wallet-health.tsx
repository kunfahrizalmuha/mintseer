import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { Fragment, useState } from 'react'
import { Pressable, View } from 'react-native'
import { fetchTokenFacts } from '@/features/scan/data-access/fetch-token-facts'
import type { RiskLevel } from '@/features/scan/util/risk-score'
import { buildReport } from '@/features/scan/util/verdict'
import { ScanUiDivider } from '@/features/scan/ui/scan-ui-section'
import { LEVEL, NUMERIC, STATUS } from '@/features/scan/ui/scan-ui-tokens'
import { logEvent } from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { IconButton } from '@/features/shell/ui/icon-button'
import { FadeInItem } from '@/features/shell/ui/motion'
import { TokenLogo } from '@/features/shell/ui/token-logo'
import { Text } from '@/features/shell/ui/text'

type Holding = { address: string; symbol: string; name: string; image: string | null; token_type: string }
type Result = { level: RiskLevel; score: number; headline: string } | { error: true }

const MAX_TOKENS = 5

// Runs the full 19-check report on the wallet's largest tokens, one at a time to stay inside rate limits.
export function WalletHealth({ holdings }: { holdings: Holding[] }) {
  const router = useRouter()
  const { tintColor } = useTheme()
  const targets = holdings.filter((h) => h.token_type !== 'native').slice(0, MAX_TOKENS)
  const [results, setResults] = useState<Record<string, Result>>({})
  const [running, setRunning] = useState(false)

  if (!targets.length) return null
  const done = targets.filter((t) => results[t.address]).length
  const risky = targets.filter((t) => {
    const r = results[t.address]
    return r && !('error' in r) && (r.level === 'High' || r.level === 'Critical')
  }).length

  const run = async () => {
    setRunning(true)
    setResults({})
    for (const token of targets) {
      try {
        const report = buildReport(await fetchTokenFacts(token.address))
        setResults((prev) => ({
          ...prev,
          [token.address]: { headline: report.verdict.headline, level: report.score.level, score: report.score.score },
        }))
      } catch {
        setResults((prev) => ({ ...prev, [token.address]: { error: true } }))
      }
    }
    setRunning(false)
    logEvent('scan', 'Wallet health check', `${targets.length} tokens checked`)
  }

  return (
    <View className="gap-3 rounded-3xl bg-surface p-4">
      <View className="flex-row items-center gap-2">
        <Ionicons color={tintColor} name="medkit-outline" size={20} />
        <Text className="flex-1 text-[19px] font-semibold text-foreground">Wallet health</Text>
        {done === targets.length && !running ? (
          <Text
            className={`text-sm font-semibold ${risky ? 'text-fail' : 'text-pass'}`}
          >
            {risky ? `${risky} risky` : 'No risky tokens'}
          </Text>
        ) : null}
      </View>
      <Text className="text-sm leading-5 text-muted">
        Runs the full 19-check report on your {targets.length} largest tokens.
      </Text>
      {done > 0 ? (
        <View className="rounded-3xl bg-surface">
          {targets.map((t, index) => {
            const r = results[t.address]
            return (
              <Fragment key={t.address}>
                {index > 0 ? <ScanUiDivider /> : null}
                <FadeInItem index={index}>
                  <Pressable
                    accessibilityRole="button"
                    className="min-h-12 flex-row items-center gap-3 px-3 py-2"
                    onPress={() => router.push({ params: { mint: t.address }, pathname: '/token/[mint]' })}
                  >
                    <TokenLogo mint={t.address} size={32} symbol={t.symbol} uri={t.image} />
                    <Text className="flex-1 text-sm text-foreground" numberOfLines={1}>
                      {t.symbol}
                    </Text>
                    {!r ? (
                      <Text className="text-xs text-muted">{running ? 'Checking...' : ''}</Text>
                    ) : 'error' in r ? (
                      <Text className="text-xs text-muted">No data</Text>
                    ) : (
                      <Text
                        className={`text-sm font-semibold ${STATUS[LEVEL[r.level].status].textClass}`}
                        style={NUMERIC}
                      >
                        {r.level} {r.score}
                      </Text>
                    )}
                  </Pressable>
                </FadeInItem>
              </Fragment>
            )
          })}
        </View>
      ) : null}
      <IconButton
        icon={running ? 'hourglass-outline' : 'pulse-outline'}
        isDisabled={running}
        label={running ? `Checking ${done + 1} of ${targets.length}...` : done ? 'Check again' : 'Check wallet health'}
        onPress={() => void run()}
        size="md"
        variant="secondary"
      />
    </View>
  )
}
