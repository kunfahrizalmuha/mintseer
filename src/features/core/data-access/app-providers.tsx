import { createSolanaRpcSubscriptions } from '@solana/kit'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AppIdentity } from '@wallet-ui/react-native-kit'
import { MobileWalletProvider } from '@wallet-ui/react-native-kit'
import { HeroUINativeProvider } from 'heroui-native/provider'
import { View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import type { PropsWithChildren, ReactNode } from 'react'

import { kitRpcFor } from '@/features/api/solana-rpc'
import { ClusterProvider, useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { createClusterProps } from '@/features/cluster/data-access/create-cluster-props'
import { ShellUiThemeStatusBar } from '@/features/shell/ui/shell-ui-theme-status-bar'

const identity: AppIdentity = { name: 'Mintseer', uri: 'mintseer://mintseer' }
// One quick retry: the API client already switches hosts on network failures, so long retry chains only keep
// skeletons on screen. Data stays fresh for a minute and cached for ten.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { gcTime: 10 * 60_000, retry: 1, retryDelay: 800, staleTime: 60_000 },
  },
})
const clusterConfig = createClusterProps()

// The wallet kit's own RPC client gets the same proxy fallback as the rest of the app.
function createWalletClient(cluster: { url: string; urlWs?: string }) {
  return {
    rpc: kitRpcFor(cluster.url),
    rpcSubscriptions: createSolanaRpcSubscriptions(cluster.urlWs ?? cluster.url.replace(/^http/, 'ws')),
  }
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <HeroUINativeProvider config={{ devInfo: { stylingPrinciples: false } }}>
        <QueryClientProvider client={queryClient}>
          <ClusterProvider store={clusterConfig.store}>
            <AppWalletProviders>{children}</AppWalletProviders>
          </ClusterProvider>
        </QueryClientProvider>
      </HeroUINativeProvider>
    </GestureHandlerRootView>
  )
}

function AppWalletProviders({ children }: PropsWithChildren) {
  const { cluster } = useAppCluster()

  return (
    <MobileWalletProvider cluster={cluster} createClient={createWalletClient} identity={identity}>
      <View className="flex-1 bg-background">
        {children}
        <ShellUiThemeStatusBar />
      </View>
    </MobileWalletProvider>
  )
}
