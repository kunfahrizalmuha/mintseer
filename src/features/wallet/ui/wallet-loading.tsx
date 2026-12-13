import { useLoadProgress } from '@/features/shell/data-access/load-progress'
import { type LoadingStep, LoadingSteps } from '@/features/shell/ui/loading-steps'
import { activityProgressKey, holdingsProgressKey } from '@/features/wallet/data-access/wallet-chain'

// What each wallet read is doing right now, step by step, for the loading cards on Wallet and Wallet X-ray.

export function useHoldingsSteps(address: string): LoadingStep[] {
  const { done } = useLoadProgress(holdingsProgressKey(address))
  const chain = done.includes('chain')
  return [
    { label: 'Balances on Solana', state: chain ? 'done' : 'working' },
    { label: 'Names and prices from CoinGecko', state: done.includes('prices') ? 'done' : chain ? 'working' : 'waiting' },
  ]
}

export function useActivitySteps(address: string, active = true): LoadingStep[] {
  const { count, done, total } = useLoadProgress(activityProgressKey(address))
  const listed = done.includes('list')
  const read = done.includes('read')
  return [
    {
      detail: listed ? `${total} found` : undefined,
      label: 'Finding recent transactions',
      state: listed ? 'done' : active ? 'working' : 'waiting',
    },
    {
      detail: listed && total ? `${count} of ${total}` : undefined,
      fraction: total ? count / total : 0,
      label: 'Reading each transaction',
      state: read ? 'done' : listed ? 'working' : 'waiting',
    },
    { label: 'Token names and logos', state: done.includes('names') ? 'done' : read ? 'working' : 'waiting' },
  ]
}

export function HoldingsLoading({ address }: { address: string }) {
  return <LoadingSteps steps={useHoldingsSteps(address)} title="Reading this wallet" />
}

export function ActivityLoading({ address }: { address: string }) {
  return <LoadingSteps steps={useActivitySteps(address)} title="Reading the history" />
}
