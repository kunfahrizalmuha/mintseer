// .skr domains and Seeker Genesis Tokens live on mainnet no matter which cluster the app targets. The Kit RPC used
// here falls back to the Mintseer proxy when the phone cannot reach the public RPC host.
export { mainnetKitRpc as mainnetRpc } from '@/features/api/solana-rpc'
