import type { SolanaClusterId } from '@wallet-ui/react-native-kit'
import { useRouter } from 'expo-router'
import type { Href } from 'expo-router'
import { Select } from 'heroui-native/select'
import { View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'

const CLUSTER_SETTINGS_VALUE = 'cluster-settings'
// What each network means for a person, shown under its name instead of its server address.
const NETWORK_NOTES: Record<string, string> = {
  'solana:devnet': 'Free test SOL for developers. Nothing here has value.',
  'solana:localnet': 'A test network on your own computer',
  'solana:mainnet': 'Real SOL and tokens. Use this one.',
  'solana:testnet': 'Test network for validators. Nothing here has value.',
}
const SETTINGS_CLUSTER_HREF = '/wallet/cluster' as Href

export function ClusterUiSelect({
  contentWidth = 'trigger',
  triggerClassName = 'w-full',
}: {
  contentWidth?: 'trigger' | number
  triggerClassName?: string
}) {
  const { cluster: activeCluster, clusters, setCluster } = useAppCluster()
  const router = useRouter()

  return (
    <Select
      onValueChange={(option) => {
        if (option) {
          if (option.value === CLUSTER_SETTINGS_VALUE) {
            router.push(SETTINGS_CLUSTER_HREF)
            return
          }

          const nextCluster = clusters.find((cluster) => cluster.id === option.value)
          if (!nextCluster?.isEnabled) {
            return
          }

          setCluster(option.value as SolanaClusterId)
        }
      }}
      value={{ label: activeCluster.label, value: activeCluster.id }}
    >
      <Select.Trigger className={triggerClassName}>
        <View className="flex-row items-center gap-2">
          {/* Green on mainnet (real money), amber on test networks. */}
          <View
            className={`h-2 w-2 rounded-full ${activeCluster.id === 'solana:mainnet' ? 'bg-pass' : 'bg-caution'}`}
          />
          <Select.Value placeholder="Network" />
        </View>
      </Select.Trigger>
      <Select.Portal>
        <Select.Overlay />
        <Select.Content align="start" placement="bottom" presentation="popover" width={contentWidth}>
          <Select.ListLabel>Network</Select.ListLabel>
          {clusters.map((cluster) => (
            <Select.Item
              className={!cluster.isEnabled ? 'opacity-50' : undefined}
              disabled={!cluster.isEnabled}
              key={cluster.id}
              label={cluster.label}
              value={cluster.id}
            >
              <View className="flex-1 gap-1">
                <Select.ItemLabel className={!cluster.isEnabled ? 'text-muted' : undefined} />
                <Select.ItemDescription>{NETWORK_NOTES[cluster.id] ?? cluster.url}</Select.ItemDescription>
              </View>
            </Select.Item>
          ))}
          <Select.Item label="Network settings" value={CLUSTER_SETTINGS_VALUE}>
            <View className="flex-1 gap-1">
              <Select.ItemLabel />
              <Select.ItemDescription>For developers: change the server address of each network</Select.ItemDescription>
            </View>
          </Select.Item>
        </Select.Content>
      </Select.Portal>
    </Select>
  )
}
