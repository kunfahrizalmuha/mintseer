import { useRouter } from 'expo-router'
import { Fragment, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useRecentScans } from '@/features/scan/data-access/recent-scans'
import { parseScanInput } from '@/features/scan/util/parse-scan-input'
import { ScanUiDivider, ScanUiSection } from '@/features/scan/ui/scan-ui-section'
import { MONO } from '@/features/scan/ui/scan-ui-tokens'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { TokenLogo } from '@/features/shell/ui/token-logo'
import { useWatchlist } from '@/features/watch/data-access/watchlist-store'
import { IconButton } from '@/features/shell/ui/icon-button'
import { Text, TextInput } from '@/features/shell/ui/text'

export function TradeSelect() {
  const router = useRouter()
  const watch = useWatchlist()
  const recent = useRecentScans()
  const { mutedColor } = useTheme()
  const [input, setInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const open = (mint: string) => router.push({ params: { mint }, pathname: '/trade/[mint]' })
  const choices = [...watch.map((w) => ({ image: w.imageUrl, mint: w.mint, name: w.name, symbol: w.symbol }))]
  for (const r of recent)
    if (!choices.some((c) => c.mint === r.mint))
      choices.push({ image: r.imageUrl, mint: r.mint, name: r.name, symbol: r.symbol })

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-6 px-4 pt-4 pb-10"
      keyboardShouldPersistTaps="handled"
    >
      <View className="gap-3">
        <Text className="text-sm font-medium text-foreground">Token address</Text>
        <TextInput
          accessibilityLabel="Token address to trade"
          autoCapitalize="none"
          className="min-h-12 rounded-2xl bg-surface px-4 text-base text-foreground"
          onChangeText={(v) => {
            setInput(v)
            setError(null)
          }}
          placeholder="Paste a token address or link"
          placeholderTextColor={mutedColor}
          style={MONO}
          value={input}
        />
        {error ? <Text className="text-sm text-fail">{error}</Text> : null}
        <IconButton
          onPress={() => {
            const parsed = parseScanInput(input)
            if (parsed.ok) open(parsed.mint)
            else setError('No Solana token address found in what you pasted.')
          }}
          size="lg"
          icon="arrow-forward"
          label="Continue"
        />
      </View>
      {choices.length ? (
        <ScanUiSection note="Tokens you watch or checked recently." title="Pick a token">
          {choices.map((c, index) => (
            <Fragment key={c.mint}>
              {index > 0 ? <ScanUiDivider /> : null}
              <Pressable
                accessibilityRole="button"
                android_ripple={{ color: '#80808033' }}
                className="min-h-14 flex-row items-center gap-3 px-4 py-3"
                onPress={() => open(c.mint)}
              >
                <TokenLogo mint={c.mint} size={36} symbol={c.symbol} uri={c.image} />
                <Text className="flex-1 text-base text-foreground">
                  {c.symbol} <Text className="text-muted">{c.name}</Text>
                </Text>
              </Pressable>
            </Fragment>
          ))}
        </ScanUiSection>
      ) : null}
    </ScrollView>
  )
}
