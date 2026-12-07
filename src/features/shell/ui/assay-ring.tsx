import type { ReactNode } from 'react'
import { View } from 'react-native'
import { Circle, Svg } from 'react-native-svg'

import type { CheckStatus } from '@/features/scan/util/risk-rules'
import { useTheme } from '@/features/shell/data-access/use-theme'

// The signature detail (brand/BRAND.md): a checked token wears its checks as a ring of segments around its logo,
// heaviest check first, clockwise from the top. Green passed, amber caution, red failed, grey no data.
const CODE: Record<string, CheckStatus> = { f: 'fail', p: 'pass', u: 'unknown', w: 'warn' }

export function encodeRing(statuses: CheckStatus[]): string {
  return statuses.map((s) => s[0]).join('')
}

const DARK: Record<CheckStatus, string> = { fail: '#F87171', pass: '#34D399', unknown: '#2A2E36', warn: '#FBBF24' }
const LIGHT: Record<CheckStatus, string> = { fail: '#DC2626', pass: '#059669', unknown: '#D4D7DD', warn: '#D97706' }

export function AssayRing({ children, ring, size }: { ring: string; size: number; children: ReactNode }) {
  const { isLight } = useTheme()
  const palette = isLight ? LIGHT : DARK
  const statuses = [...ring].map((c) => CODE[c] ?? 'unknown')
  const stroke = Math.max(2.5, size * 0.075)
  const r = (size - stroke) / 2
  const circumference = 2 * Math.PI * r
  const segment = circumference / Math.max(1, statuses.length)
  const gap = Math.min(segment * 0.35, Math.max(1.4, stroke * 0.5))
  const inner = size - 2 * (stroke + Math.max(1.5, stroke * 0.55))
  return (
    <View style={{ alignItems: 'center', height: size, justifyContent: 'center', width: size }}>
      <Svg height={size} style={{ position: 'absolute' }} width={size}>
        {statuses.map((status, index) => (
          <Circle
            cx={size / 2}
            cy={size / 2}
            fill="none"
            key={index}
            origin={`${size / 2}, ${size / 2}`}
            r={r}
            rotation={-90}
            stroke={palette[status]}
            strokeDasharray={`${segment - gap} ${circumference - segment + gap}`}
            strokeDashoffset={-index * segment}
            strokeWidth={stroke}
          />
        ))}
      </Svg>
      <View style={{ height: inner, width: inner }}>{children}</View>
    </View>
  )
}

export { CODE as RING_CODES }
