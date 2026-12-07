import Ionicons from '@expo/vector-icons/Ionicons'
import { Fragment } from 'react'
import { Pressable, View } from 'react-native'
import { useTheme } from '@/features/shell/data-access/use-theme'
import type { TokenFacts } from '@/features/scan/data-access/token-facts'
import { formatAge, formatUsd } from '@/features/scan/util/format'

import { openLink, ScanUiDivider, ScanUiLinkRow, ScanUiSection } from './scan-ui-section'
import { NUMERIC } from './scan-ui-tokens'
import { Text } from '@/features/shell/ui/text'

export function ScanUiPools({ facts }: { facts: TokenFacts }) {
  const { mutedColor } = useTheme()
  const pools = facts.pools.slice(0, 5)
  if (!pools.length) return null
  return (
    <ScanUiSection
      collapseKey="pools"
      defaultOpen={false}
      icon="water-outline"
      note="Where it trades, deepest first."
      title="Trading pools"
    >
      {pools.map((pool, index) => (
        <Fragment key={pool.address}>
          {index > 0 ? <ScanUiDivider /> : null}
          <Pressable
            accessibilityHint="Opens the pool on GeckoTerminal"
            accessibilityRole="link"
            android_ripple={{ color: '#80808033' }}
            className="min-h-12 flex-row items-center gap-3 px-4 py-3"
            onPress={() => openLink(`https://www.geckoterminal.com/solana/pools/${pool.address}`)}
          >
            <View className="flex-1 gap-0.5">
              <Text className="text-base text-foreground" numberOfLines={1}>
                {pool.name}
              </Text>
              <Text className="text-xs text-muted" numberOfLines={1}>
                {[pool.dex, pool.createdAt ? `opened ${formatAge(pool.createdAt, facts.fetchedAt)} ago` : null]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <View className="items-end gap-0.5">
              <Text className="text-sm font-medium text-foreground" style={NUMERIC}>
                {formatUsd(pool.liquidityUsd)}
              </Text>
              <Text className="text-xs text-muted" style={NUMERIC}>
                {formatUsd(pool.volume24hUsd)} / 24h
              </Text>
            </View>
            <Ionicons color={mutedColor} name="chevron-forward" size={16} />
          </Pressable>
        </Fragment>
      ))}
    </ScanUiSection>
  )
}

export function ScanUiLinks({ facts }: { facts: TokenFacts }) {
  const links: { label: string; url: string; hint?: string }[] = []
  for (const site of facts.socials.websites.slice(0, 2)) links.push({ hint: site, label: 'Website', url: site })
  if (facts.socials.twitter) {
    links.push({ hint: `@${facts.socials.twitter}`, label: 'X', url: `https://x.com/${facts.socials.twitter}` })
  }
  if (facts.socials.telegram) {
    links.push({
      hint: `t.me/${facts.socials.telegram}`,
      label: 'Telegram',
      url: `https://t.me/${facts.socials.telegram}`,
    })
  }
  if (facts.socials.discord) links.push({ hint: facts.socials.discord, label: 'Discord', url: facts.socials.discord })
  if (facts.coingeckoCoinId) {
    links.push({ label: 'CoinGecko page', url: `https://www.coingecko.com/en/coins/${facts.coingeckoCoinId}` })
  }
  links.push({ label: 'GeckoTerminal chart', url: `https://www.geckoterminal.com/solana/tokens/${facts.mint}` })
  links.push({ label: 'Solscan explorer', url: `https://solscan.io/token/${facts.mint}` })

  return (
    <ScanUiSection
      collapseKey="links"
      defaultOpen={false}
      note="Project links come from the token's listing. Check they are real before trusting them."
      icon="link-outline"
      title="Links"
    >
      {links.map((link, index) => (
        <Fragment key={link.url}>
          {index > 0 ? <ScanUiDivider /> : null}
          <ScanUiLinkRow hint={link.hint} label={link.label} url={link.url} />
        </Fragment>
      ))}
    </ScanUiSection>
  )
}

export function ScanUiAttribution({ facts }: { facts: TokenFacts }) {
  const time = new Date(facts.fetchedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  return (
    <View className="gap-2 pb-6">
      <Pressable
        accessibilityRole="link"
        className="min-h-12 justify-center"
        onPress={() => openLink('https://www.coingecko.com/en/api')}
      >
        <Text className="text-sm text-muted">
          Price, pool, holder and security data provided by{' '}
          <Text className="font-semibold text-brand underline">CoinGecko</Text>.
        </Text>
      </Pressable>
      <Text className="text-xs leading-5 text-muted" style={NUMERIC}>
        Swap quotes from Jupiter. Mint account read on Solana. Checked at {time}. This is information, not financial
        advice.
      </Text>
      {facts.gaps.length ? (
        <Text className="text-xs leading-5 text-caution">
          Missing this time: {facts.gaps.join(', ')}. Checks that needed it show No data.
        </Text>
      ) : null}
    </View>
  )
}
