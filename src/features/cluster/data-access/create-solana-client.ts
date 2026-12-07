import { createClient } from '@solana/kit'
import { rpcConnection, solanaRpcSubscriptionsConnection } from '@solana/kit-plugin-rpc'
import type { SolanaCluster } from '@wallet-ui/react-native-kit'

import { kitRpcFor } from '@/features/api/solana-rpc'

// RPC calls fall back to the Mintseer proxy when the phone cannot reach the public host; subscriptions stay direct.
export function createSolanaClient(cluster: SolanaCluster) {
  return createClient()
    .use(rpcConnection(kitRpcFor(cluster.url)))
    .use(solanaRpcSubscriptionsConnection(cluster.urlWs ?? cluster.url.replace(/^http/, 'ws')))
}

export type SolanaClient = ReturnType<typeof createSolanaClient>
