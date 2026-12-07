import { View } from 'react-native'
import { Circle, Path, Svg } from 'react-native-svg'

import { useTheme } from '@/features/shell/data-access/use-theme'

import { Text } from './text'

// The Mintseer mark (brand/logo/mintseer-mark.svg): an upper lid over an iris of 12 segments, the assay ring.
// Same geometry as the brand files, drawn live so it follows the theme.
export function BrandMark({ height = 22 }: { height?: number }) {
  const { foregroundColor, tintColor } = useTheme()
  const width = (height * 704) / 440
  return (
    <Svg height={height} viewBox="160 290 704 440" width={width}>
      <Path
        d="M206 502 C 312 284, 712 284, 818 502"
        fill="none"
        stroke={foregroundColor}
        strokeLinecap="round"
        strokeWidth={62}
      />
      <Circle
        cx={512}
        cy={554}
        fill="none"
        r={132}
        rotation={-90}
        origin="512, 554"
        stroke={tintColor}
        strokeDasharray="48 21.1"
        strokeWidth={58}
      />
      <Circle cx={512} cy={554} fill={foregroundColor} r={50} />
    </Svg>
  )
}

// Mark plus wordmark, for the app's home header.
export function BrandLockup() {
  return (
    <View accessibilityLabel="Mintseer" accessibilityRole="header" className="flex-row items-center gap-2">
      <BrandMark height={20} />
      <Text className="text-[22px] font-semibold tracking-tight text-foreground">mintseer</Text>
    </View>
  )
}
