import * as SystemUI from 'expo-system-ui'
import { useEffect } from 'react'
import { Uniwind, useUniwind } from 'uniwind'

export type Theme = 'dark' | 'light' | 'system'
export type ThemeOption = { label: string; name: Theme }

// Brand palette (DESIGN.md / brand/BRAND.md). tintColor is Seer azure: brand, links, focus, active icons.
const ACCENT_DARK = '#3D8BFF'
const ACCENT_LIGHT = '#2563EB'
const BG_DARK = '#0B0C0F'
const BG_LIGHT = '#FFFFFF'
const FG_DARK = '#F4F5F7'
const FG_LIGHT = '#0B0C0F'
const MUTED_DARK = '#9BA1AC'
const MUTED_LIGHT = '#5B6270'
// Card surface (ink 900 / mist), for native props that cannot take a class name.
const SURFACE_DARK = '#15171C'
const SURFACE_LIGHT = '#F2F3F5'

const themes: ThemeOption[] = [
  { label: 'Dark', name: 'dark' },
  { label: 'Light', name: 'light' },
  { label: 'System', name: 'system' },
]

export interface UseThemeResult {
  activeTheme: Theme
  backgroundColor: string
  foregroundColor: string
  iconColor: { default: string; selected: string }
  indicatorColor: string
  isDark: boolean
  isLight: boolean
  mutedColor: string
  navigationHeaderOptions: {
    headerShadowVisible: false
    headerStyle: { backgroundColor: string }
    headerTitleAlign: 'left'
    headerTintColor: string
    headerTitleStyle: { color: string; fontFamily: string; fontWeight: '600' }
  }
  theme: 'dark' | 'light'
  themes: ThemeOption[]
  tintColor: string
  surfaceColor: string
  // Icons and text drawn on the primary pill (fog on dark, ink on light).
  onAccentColor: string
}

export function setTheme(theme: Theme) {
  Uniwind.setTheme(theme)
}

export function useTheme(): UseThemeResult {
  const { hasAdaptiveThemes, theme } = useUniwind()
  const isDark = theme === 'dark'
  const isLight = theme === 'light'
  const backgroundColor = isLight ? BG_LIGHT : BG_DARK
  const foregroundColor = isLight ? FG_LIGHT : FG_DARK
  const mutedColor = isLight ? MUTED_LIGHT : MUTED_DARK
  const tintColor = isLight ? ACCENT_LIGHT : ACCENT_DARK

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(backgroundColor).catch(() => undefined)
  }, [backgroundColor])

  return {
    activeTheme: hasAdaptiveThemes ? 'system' : theme,
    backgroundColor,
    foregroundColor,
    iconColor: { default: mutedColor, selected: tintColor },
    indicatorColor: isLight ? '#E6F4FE' : '#102A43',
    isDark,
    isLight,
    mutedColor,
    navigationHeaderOptions: {
      headerShadowVisible: false,
      headerStyle: { backgroundColor },
      headerTitleAlign: 'left',
      headerTintColor: tintColor,
      headerTitleStyle: { color: foregroundColor, fontFamily: 'Onest', fontWeight: '600' },
    },
    theme,
    themes,
    tintColor,
    surfaceColor: isLight ? SURFACE_LIGHT : SURFACE_DARK,
    onAccentColor: isLight ? BG_LIGHT : BG_DARK,
  }
}
