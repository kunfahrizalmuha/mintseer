import Ionicons from '@expo/vector-icons/Ionicons'
import { useState } from 'react'
import { Image, Pressable, ScrollView, useWindowDimensions, View } from 'react-native'
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated'

import { useTheme } from '@/features/shell/data-access/use-theme'
import { PressableScale } from '@/features/shell/ui/motion'
import { TokenLogo } from '@/features/shell/ui/token-logo'

import { type BrowserTab, closeAllTabs, closeTab, hostOf, useBrowser } from './data-access/browser-store'
import { checkSite } from './data-access/site-check'
import { Text } from '@/features/shell/ui/text'

const GAP = 12

function TabPreview({ height, tab }: { tab: BrowserTab; height: number }) {
  const { mutedColor } = useTheme()
  const [broken, setBroken] = useState<string | null>(null)
  if (tab.thumb && broken !== tab.thumb) {
    return (
      <Image
        accessibilityIgnoresInvertColors
        onError={() => setBroken(tab.thumb)}
        resizeMode="cover"
        source={{ uri: tab.thumb }}
        style={{ height, width: '100%' }}
      />
    )
  }
  return (
    <View className="items-center justify-center gap-2 bg-surface" style={{ height }}>
      {tab.url ? (
        <>
          <TokenLogo shape="rounded" size={48} symbol={tab.title || hostOf(tab.url)} uri={tab.icon} />
          <Text className="px-3 text-center text-xs text-muted" numberOfLines={1}>
            {hostOf(tab.url)}
          </Text>
        </>
      ) : (
        <>
          <Ionicons color={mutedColor} name="compass-outline" size={36} />
          <Text className="text-xs text-muted">Start page</Text>
        </>
      )}
    </View>
  )
}

// A grid of open tabs, each with a picture of the page as it was last seen.
export function BrowserTabs({
  onDone,
  onNewTab,
  onSelect,
  topInset,
}: {
  onDone: () => void
  onNewTab: () => void
  onSelect: (id: string) => void
  topInset: number
}) {
  const { width } = useWindowDimensions()
  const { foregroundColor, isDark, mutedColor, onAccentColor } = useTheme()
  const { activeId, tabs } = useBrowser()
  const cardWidth = (width - GAP * 3) / 2
  const previewHeight = cardWidth * 1.35

  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      style={{
        backgroundColor: isDark ? '#000000' : '#F5F5F5',
        bottom: 0,
        left: 0,
        paddingTop: topInset,
        position: 'absolute',
        right: 0,
        top: 0,
      }}
    >
      <View className="min-h-14 flex-row items-center px-4">
        <Text accessibilityRole="header" className="flex-1 text-[19px] font-semibold text-foreground">
          {tabs.length} tab{tabs.length === 1 ? '' : 's'}
        </Text>
        {tabs.length > 1 ? (
          <Pressable accessibilityRole="button" className="min-h-11 justify-center px-2" onPress={closeAllTabs}>
            <Text className="text-sm font-medium text-fail">Close all</Text>
          </Pressable>
        ) : null}
      </View>
      <ScrollView contentContainerStyle={{ columnGap: GAP, flexDirection: 'row', flexWrap: 'wrap', padding: GAP, rowGap: GAP }}>
        {tabs.map((tab, index) => {
          const active = tab.id === activeId
          const check = checkSite(tab.url)
          return (
            <Animated.View
              entering={ZoomIn.delay(Math.min(index, 6) * 35).duration(200)}
              key={tab.id}
              style={{ width: cardWidth }}
            >
              <PressableScale
                accessibilityHint="Switches to this tab"
                accessibilityLabel={tab.title || hostOf(tab.url) || 'Start page'}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                className={`overflow-hidden rounded-2xl border-2 bg-background ${active ? 'border-brand' : 'border-transparent'}`}
                onPress={() => onSelect(tab.id)}
              >
                <View
                  className={`min-h-10 flex-row items-center gap-2 pl-2.5 ${active ? 'bg-accent' : 'bg-surface-secondary'}`}
                >
                  {check.kind === 'lookalike' ? (
                    <Ionicons color={active ? onAccentColor : '#DC2626'} name="warning" size={14} />
                  ) : tab.url ? (
                    <TokenLogo shape="rounded" size={16} symbol={tab.title || hostOf(tab.url)} uri={tab.icon} />
                  ) : (
                    <Ionicons color={active ? onAccentColor : mutedColor} name="compass-outline" size={14} />
                  )}
                  <Text
                    className={`flex-1 text-xs font-medium ${active ? 'text-accent-foreground' : 'text-foreground'}`}
                    numberOfLines={1}
                  >
                    {tab.title || hostOf(tab.url) || 'New tab'}
                  </Text>
                  <Pressable
                    accessibilityLabel="Close tab"
                    accessibilityRole="button"
                    className="h-10 w-10 items-center justify-center"
                    onPress={() => closeTab(tab.id)}
                  >
                    <Ionicons
                      color={active ? onAccentColor : mutedColor}
                      name="close"
                      size={18}
                    />
                  </Pressable>
                </View>
                <TabPreview height={previewHeight} tab={tab} />
              </PressableScale>
            </Animated.View>
          )
        })}
      </ScrollView>
      <View className="flex-row items-center justify-between border-t border-border px-4 py-3">
        <PressableScale
          accessibilityLabel="New tab"
          accessibilityRole="button"
          className="h-12 w-12 items-center justify-center rounded-full bg-surface-secondary"
          onPress={onNewTab}
        >
          <Ionicons color={foregroundColor} name="add" size={26} />
        </PressableScale>
        <PressableScale
          accessibilityLabel="Done"
          accessibilityRole="button"
          className="h-12 flex-row items-center gap-2 rounded-full bg-accent px-5"
          onPress={onDone}
        >
          <Ionicons color={onAccentColor} name="checkmark" size={20} />
          <Text className="text-base font-semibold text-accent-foreground">Done</Text>
        </PressableScale>
      </View>
    </Animated.View>
  )
}
