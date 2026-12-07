import Ionicons from '@expo/vector-icons/Ionicons'
import { type Href, useRouter } from 'expo-router'
import { Fragment, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { ScanUiDivider } from '@/features/scan/ui/scan-ui-section'
import { useConnectedApps } from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { FadeInItem, PressableScale } from '@/features/shell/ui/motion'
import { TokenLogo } from '@/features/shell/ui/token-logo'

import { clearRecents, hostOf, type SiteEntry, useBrowser } from './data-access/browser-store'
import { CATEGORIES, type SiteCategory, siteIcon, VERIFIED_SITES, type VerifiedSite } from './data-access/site-check'
import { Text } from '@/features/shell/ui/text'

function SectionTitle({ action, icon, title }: { title: string; icon?: string; action?: React.ReactNode }) {
  const { tintColor } = useTheme()
  return (
    <View className="flex-row items-center gap-2">
      {icon ? <Ionicons color={tintColor} name={icon as never} size={18} /> : null}
      <Text accessibilityRole="header" className="flex-1 text-[19px] font-semibold text-foreground">
        {title}
      </Text>
      {action}
    </View>
  )
}

function SiteRow({ entry, onOpen }: { entry: SiteEntry; onOpen: (url: string) => void }) {
  const { mutedColor } = useTheme()
  return (
    <Pressable
      accessibilityHint="Opens the site"
      accessibilityLabel={entry.title}
      accessibilityRole="button"
      android_ripple={{ color: '#80808033' }}
      className="min-h-14 flex-row items-center gap-3 px-4 py-2.5"
      onPress={() => onOpen(entry.url)}
    >
      <TokenLogo shape="rounded" size={40} symbol={entry.title || hostOf(entry.url)} uri={entry.icon} />
      <View className="flex-1">
        <Text className="text-base font-medium text-foreground" numberOfLines={1}>
          {entry.title}
        </Text>
        <Text className="text-xs text-muted" numberOfLines={1}>
          {hostOf(entry.url)}
        </Text>
      </View>
      <Ionicons color={mutedColor} name="open-outline" size={18} />
    </Pressable>
  )
}

export function VerifiedRow({ onOpen, site }: { site: VerifiedSite; onOpen: (url: string) => void }) {
  const { mutedColor } = useTheme()
  return (
    <Pressable
      accessibilityHint="Opens the official site"
      accessibilityLabel={`${site.name}, verified. ${site.note}`}
      accessibilityRole="button"
      android_ripple={{ color: '#80808033' }}
      className="min-h-14 flex-row items-center gap-3 px-4 py-2.5"
      onPress={() => onOpen(site.url)}
    >
      <TokenLogo shape="rounded" size={40} symbol={site.name} uri={siteIcon(site.url)} />
      <View className="flex-1">
        <View className="flex-row items-center gap-1">
          <Text className="text-base font-medium text-foreground" numberOfLines={1}>
            {site.name}
          </Text>
          <Ionicons color="#10B981" name="shield-checkmark" size={14} />
        </View>
        <Text className="text-xs text-muted" numberOfLines={1}>
          {site.note} · {site.domains[0]}
        </Text>
      </View>
      <Ionicons color={mutedColor} name="chevron-forward" size={18} />
    </Pressable>
  )
}

// The page a new tab opens on: recent sites, bookmarks and the verified list.
export function BrowserStartPage({ onOpen }: { onOpen: (url: string) => void }) {
  const router = useRouter()
  const { tintColor } = useTheme()
  const { bookmarks, recents } = useBrowser()
  const apps = useConnectedApps()
  const [category, setCategory] = useState<SiteCategory | 'all'>('all')
  const sites = VERIFIED_SITES.filter((s) => category === 'all' || s.category === category)

  return (
    <ScrollView contentContainerClassName="gap-7 px-4 pb-10 pt-4" keyboardShouldPersistTaps="handled">
      <FadeInItem>
        <View className="flex-row items-center gap-3 rounded-2xl border border-brand/30 bg-brand/10 p-4">
          <Ionicons color={tintColor} name="shield-half-outline" size={28} />
          <View className="flex-1 gap-0.5">
            <Text className="text-base font-semibold text-foreground">Browse with a site check</Text>
            <Text className="text-sm leading-5 text-muted">
              Every address is compared with the official one. Fake copies get a red warning before you connect.
            </Text>
          </View>
        </View>
      </FadeInItem>

      {recents.length ? (
        <View className="gap-3">
          <SectionTitle
            action={
              <Pressable accessibilityRole="button" className="min-h-11 justify-center px-1" onPress={clearRecents}>
                <Text className="text-sm font-medium text-brand">Clear all</Text>
              </Pressable>
            }
            icon="time-outline"
            title="Recents"
          />
          <View className="overflow-hidden rounded-3xl bg-surface">
            {recents.slice(0, 6).map((entry, index) => (
              <Fragment key={entry.origin}>
                {index > 0 ? <ScanUiDivider /> : null}
                <FadeInItem index={index}>
                  <SiteRow entry={entry} onOpen={onOpen} />
                </FadeInItem>
              </Fragment>
            ))}
          </View>
        </View>
      ) : null}

      {bookmarks.length ? (
        <View className="gap-3">
          <SectionTitle icon="bookmark-outline" title="Bookmarks" />
          <View className="flex-row flex-wrap gap-y-4">
            {bookmarks.slice(0, 12).map((b) => (
              <PressableScale
                accessibilityLabel={`Open ${b.title}`}
                accessibilityRole="button"
                className="w-1/4 items-center gap-1.5"
                key={b.origin}
                onPress={() => onOpen(b.url)}
              >
                <TokenLogo shape="rounded" size={48} symbol={b.title} uri={b.icon} />
                <Text className="px-1 text-center text-xs text-foreground" numberOfLines={1}>
                  {b.title}
                </Text>
              </PressableScale>
            ))}
          </View>
        </View>
      ) : null}

      <View className="gap-3">
        <SectionTitle icon="shield-checkmark-outline" title="Verified sites" />
        <ScrollView contentContainerClassName="gap-2" horizontal showsHorizontalScrollIndicator={false}>
          {CATEGORIES.map((c) => {
            const selected = c.key === category
            return (
              <PressableScale
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                className={`min-h-9 justify-center rounded-full border px-4 ${selected ? 'border-accent bg-accent' : 'border-border'}`}
                key={c.key}
                onPress={() => setCategory(c.key)}
              >
                <Text
                  className={`text-sm font-medium ${selected ? 'text-accent-foreground' : 'text-foreground'}`}
                >
                  {c.label}
                </Text>
              </PressableScale>
            )
          })}
        </ScrollView>
        <View className="overflow-hidden rounded-3xl bg-surface">
          {sites.map((site, index) => (
            <Fragment key={site.name}>
              {index > 0 ? <ScanUiDivider /> : null}
              <FadeInItem index={index}>
                <VerifiedRow onOpen={onOpen} site={site} />
              </FadeInItem>
            </Fragment>
          ))}
        </View>
        <Text className="text-xs leading-4 text-muted">
          Verified means the address is the app&apos;s official one. It does not mean every token traded there is
          safe: check a token before you buy it.
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        className="min-h-14 flex-row items-center gap-3 rounded-3xl bg-surface px-4"
        onPress={() => router.push('/browser/connected-apps' as Href)}
      >
        <Ionicons color={tintColor} name="link-outline" size={20} />
        <View className="flex-1">
          <Text className="text-base text-foreground">
            {apps.length} connected app{apps.length === 1 ? '' : 's'}
          </Text>
          <Text className="text-xs text-muted">Sites that asked your wallet to connect</Text>
        </View>
        <Ionicons color="#737373" name="chevron-forward" size={18} />
      </Pressable>
    </ScrollView>
  )
}

// While typing in the address bar: matching recent sites, bookmarks and verified sites.
export function BrowserSuggestions({ onOpen, query }: { query: string; onOpen: (url: string) => void }) {
  const { mutedColor } = useTheme()
  const { bookmarks, recents } = useBrowser()
  const q = query.trim().toLowerCase()
  const match = (text: string) => !q || text.toLowerCase().includes(q)
  const seen = new Set<string>()
  const history = [...bookmarks, ...recents].filter((e) => {
    if (seen.has(e.origin) || !(match(e.title) || match(e.url))) return false
    seen.add(e.origin)
    return true
  })
  const verified = VERIFIED_SITES.filter(
    (s) => match(s.name) || s.domains.some((d) => match(d)) || match(s.note),
  ).slice(0, q ? 8 : 5)

  return (
    <ScrollView
      className="absolute inset-0 bg-background"
      contentContainerClassName="gap-5 px-4 pb-10 pt-3"
      keyboardShouldPersistTaps="handled"
    >
      {q ? (
        <Pressable
          accessibilityRole="button"
          className="min-h-12 flex-row items-center gap-3 rounded-xl bg-surface px-4"
          onPress={() => onOpen(query)}
        >
          <Ionicons color={mutedColor} name="search" size={18} />
          <Text className="flex-1 text-base text-foreground" numberOfLines={1}>
            {/^[\w-]+(\.[\w-]+)+/.test(q) ? `Go to ${query.trim()}` : `Search the web for “${query.trim()}”`}
          </Text>
          <Ionicons color={mutedColor} name="arrow-forward" size={18} />
        </Pressable>
      ) : null}
      {history.length ? (
        <View className="gap-2">
          <Text className="text-sm font-semibold text-muted">
            {q ? 'From your history' : 'Recents'}
          </Text>
          <View className="overflow-hidden rounded-3xl bg-surface">
            {history.slice(0, 5).map((entry, index) => (
              <Fragment key={entry.origin}>
                {index > 0 ? <ScanUiDivider /> : null}
                <SiteRow entry={entry} onOpen={onOpen} />
              </Fragment>
            ))}
          </View>
        </View>
      ) : null}
      {verified.length ? (
        <View className="gap-2">
          <Text className="text-sm font-semibold text-muted">Verified sites</Text>
          <View className="overflow-hidden rounded-3xl bg-surface">
            {verified.map((site, index) => (
              <Fragment key={site.name}>
                {index > 0 ? <ScanUiDivider /> : null}
                <VerifiedRow onOpen={onOpen} site={site} />
              </Fragment>
            ))}
          </View>
        </View>
      ) : null}
    </ScrollView>
  )
}
