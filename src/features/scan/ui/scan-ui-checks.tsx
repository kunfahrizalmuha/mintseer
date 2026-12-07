import Ionicons from '@expo/vector-icons/Ionicons'
import { Fragment } from 'react'
import { View } from 'react-native'
import { useTheme } from '@/features/shell/data-access/use-theme'
import type { CheckGroup, RiskCheck } from '@/features/scan/util/risk-rules'

import { ScanUiDivider, ScanUiSection } from './scan-ui-section'
import { STATUS, statusColor } from './scan-ui-tokens'
import { Text } from '@/features/shell/ui/text'

const GROUPS: {
  group: CheckGroup
  title: string
  note: string
  icon: React.ComponentProps<typeof Ionicons>['name']
}[] = [
  {
    group: 'safety',
    icon: 'shield-half-outline',
    note: 'What the token itself allows its maker to do.',
    title: 'Token safety',
  },
  {
    group: 'trading',
    icon: 'swap-horizontal-outline',
    note: 'Whether you can get in and out at a fair price.',
    title: 'Trading',
  },
  { group: 'holders', icon: 'people-outline', note: 'Who owns it and whether they are staying.', title: 'Holders' },
  {
    group: 'background',
    icon: 'time-outline',
    note: 'Age, reputation and whether it is the real one.',
    title: 'Background',
  },
]

function CheckRow({ check }: { check: RiskCheck }) {
  const { isLight } = useTheme()
  const meta = STATUS[check.status]
  return (
    <View
      accessible
      accessibilityLabel={`${check.label}: ${meta.word}. ${check.detail}`}
      className="flex-row gap-3 px-4 py-3"
    >
      <Ionicons color={statusColor(check.status, isLight)} name={meta.icon} size={22} style={{ marginTop: 1 }} />
      <View className="flex-1 gap-1">
        <View className="flex-row items-center justify-between gap-3">
          <Text className="flex-1 text-base font-semibold text-foreground">{check.label}</Text>
          <Text className={`text-sm font-medium ${meta.textClass}`}>{meta.word}</Text>
        </View>
        <Text className="text-sm leading-5 text-muted">{check.detail}</Text>
      </View>
    </View>
  )
}

export function ScanUiChecks({ checks }: { checks: RiskCheck[] }) {
  return (
    <View className="gap-6">
      {GROUPS.map(({ group, icon, note, title }) => {
        const rows = checks.filter((check) => check.group === group)
        if (!rows.length) return null
        return (
          <ScanUiSection collapseKey={'checks-' + group} icon={icon} key={group} note={note} title={title}>
            {rows.map((check, index) => (
              <Fragment key={check.key}>
                {index > 0 ? <ScanUiDivider /> : null}
                <CheckRow check={check} />
              </Fragment>
            ))}
          </ScanUiSection>
        )
      })}
    </View>
  )
}
