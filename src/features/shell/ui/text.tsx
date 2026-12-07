import type { ComponentPropsWithRef } from 'react'
import { Text as NativeText, TextInput as NativeTextInput } from 'react-native'

// Every piece of text in Mintseer is set in Onest (brand/BRAND.md). React Native has no global default font, so
// screens import Text and TextInput from here instead of react-native. Weights come from the native font family:
// font-medium, font-semibold and font-bold pick the matching Onest file.
const BRAND_FONT = { fontFamily: 'Onest' } as const

export function Text({ style, ...props }: ComponentPropsWithRef<typeof NativeText>) {
  return <NativeText {...props} style={[BRAND_FONT, style]} />
}

export function TextInput({ style, ...props }: ComponentPropsWithRef<typeof NativeTextInput>) {
  return <NativeTextInput {...props} style={[BRAND_FONT, style]} />
}
