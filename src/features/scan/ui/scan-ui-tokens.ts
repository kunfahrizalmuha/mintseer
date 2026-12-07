import type Ionicons from '@expo/vector-icons/Ionicons'
import type { ComponentProps } from 'react'
import type { TextStyle } from 'react-native'

import type { CheckStatus } from '@/features/scan/util/risk-rules'
import type { RiskLevel } from '@/features/scan/util/risk-score'

// Visual vocabulary from DESIGN.md. Status is always color plus icon plus word.

type IconName = ComponentProps<typeof Ionicons>['name']

export type StatusMeta = {
  word: string
  icon: IconName
  textClass: string
  segmentClass: string
  color: { light: string; dark: string }
}

export const STATUS: Record<CheckStatus, StatusMeta> = {
  fail: {
    color: { dark: '#F87171', light: '#B91C1C' },
    icon: 'close-circle',
    segmentClass: 'bg-fail',
    textClass: 'text-fail',
    word: 'Failed',
  },
  pass: {
    color: { dark: '#34D399', light: '#047857' },
    icon: 'checkmark-circle',
    segmentClass: 'bg-pass',
    textClass: 'text-pass',
    word: 'Passed',
  },
  unknown: {
    color: { dark: '#737373', light: '#737373' },
    icon: 'help-circle-outline',
    segmentClass: 'bg-surface-tertiary',
    textClass: 'text-muted',
    word: 'No data',
  },
  warn: {
    color: { dark: '#FBBF24', light: '#B45309' },
    icon: 'alert-circle',
    segmentClass: 'bg-caution',
    textClass: 'text-caution',
    word: 'Caution',
  },
}

export const LEVEL: Record<RiskLevel, { status: CheckStatus; panelClass: string }> = {
  Critical: { panelClass: 'bg-fail/15', status: 'fail' },
  High: { panelClass: 'bg-fail/10', status: 'fail' },
  Low: { panelClass: 'bg-pass/10', status: 'pass' },
  Moderate: { panelClass: 'bg-caution/10', status: 'warn' },
}

export const NUMERIC: TextStyle = { fontVariant: ['tabular-nums'] }
export const MONO: TextStyle = { fontFamily: 'monospace' }

export function statusColor(status: CheckStatus, isLight: boolean): string {
  return isLight ? STATUS[status].color.light : STATUS[status].color.dark
}
