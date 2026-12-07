import Ionicons from '@expo/vector-icons/Ionicons'
import { Linking, Pressable, View } from 'react-native'

import { logEvent } from '@/features/settings/data-access/app-store'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { BrandMark } from '@/features/shell/ui/brand-mark'
import { IconButton } from '@/features/shell/ui/icon-button'
import { FadeInItem } from '@/features/shell/ui/motion'
import { Text } from '@/features/shell/ui/text'

import { CURRENT_VERSION, dismissRelease, useUpdateNotice } from './app-update'

// Shown on the home screen when the developer has published a newer Mintseer.
export function UpdateCard() {
  const { mutedColor } = useTheme()
  const release = useUpdateNotice()
  if (!release) return null
  return (
    <FadeInItem className="gap-4 rounded-3xl border border-brand/40 bg-brand/10 p-5">
      <View className="flex-row items-start gap-3">
        <View className="h-11 w-11 items-center justify-center rounded-full bg-background">
          <BrandMark height={14} />
        </View>
        <View className="flex-1 gap-0.5">
          <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
            Update available: Mintseer {release.version}
          </Text>
          <Text className="text-sm text-muted">You have {CURRENT_VERSION}.</Text>
        </View>
        <Pressable
          accessibilityLabel="Hide this update until the next version"
          accessibilityRole="button"
          className="h-9 w-9 items-center justify-center rounded-full"
          hitSlop={6}
          onPress={() => {
            dismissRelease(release.versionCode)
            logEvent('app', 'Update card hidden', release.version)
          }}
        >
          <Ionicons color={mutedColor} name="close" size={20} />
        </Pressable>
      </View>
      {release.notes.length ? (
        <View className="gap-1.5">
          {release.notes.slice(0, 4).map((note) => (
            <View className="flex-row gap-2" key={note}>
              <Ionicons color={mutedColor} name="sparkles-outline" size={14} style={{ marginTop: 3 }} />
              <Text className="flex-1 text-sm leading-5 text-foreground">{note}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <IconButton
        icon="download-outline"
        label={`Get version ${release.version}`}
        onPress={() => {
          logEvent('app', 'Opened update download', release.version)
          void Linking.openURL(release.url).catch(() => undefined)
        }}
        size="md"
      />
    </FadeInItem>
  )
}
