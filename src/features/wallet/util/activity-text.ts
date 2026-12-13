import type { Activity } from '@/features/wallet/data-access/wallet-chain'

// One way to show a token amount everywhere in the wallet: up to 6 decimals for small amounts, 2 for big ones.
export function formatAmount(amount: number): string {
  const digits = amount >= 1000 ? 2 : amount >= 1 ? 4 : 6
  return amount.toLocaleString('en-US', { maximumFractionDigits: digits })
}

export type ActivityText = { title: string; detail: string; amount: string; tone: 'pass' | 'fail' | 'muted' }

// One transaction in plain words: "Bought PUNCH", "73.23 PUNCH for 0.004 SOL on Jupiter". Kept apart from the row so
// the wording can be checked against real transactions.
export function activityText(a: Activity): ActivityText {
  const sol = `${formatAmount(a.sol)} SOL`
  const tok = a.token ? `${formatAmount(a.token.amount)} ${a.token.symbol}` : sol
  // Where the trade ran, when Mintseer knows the exchange: "on Jupiter", "on Meteora DLMM".
  const on = a.venue ? ` on ${a.venue}` : ''
  let title = 'Other activity'
  let detail = 'Balances barely changed. Tap to see it on Solscan'
  let amount = ''
  let tone: 'pass' | 'fail' | 'muted' = 'muted'
  switch (a.kind) {
    case 'buy':
      title = `Bought ${a.token?.symbol}`
      detail = `${tok} for ${sol}${on}`
      amount = `+${tok}`
      tone = 'pass'
      break
    case 'sell':
      title = `Sold ${a.token?.symbol}`
      detail = `${tok} for ${sol}${on}`
      amount = `-${tok}`
      tone = 'fail'
      break
    case 'swap':
      title = `Swapped ${a.other?.symbol} for ${a.token?.symbol}`
      detail = `${formatAmount(a.other?.amount ?? 0)} ${a.other?.symbol} for ${tok}${on}`
      amount = `+${tok}`
      tone = 'pass'
      break
    case 'receive':
      // Through an exchange: the result of a trade someone sent here, or a fee share such as Pump.fun's.
      title = `Received ${a.token ? a.token.symbol : 'SOL'}`
      detail = a.venue ? `${tok} through ${a.venue}` : tok
      amount = `+${tok}`
      tone = 'pass'
      break
    case 'send':
      // Through an exchange, this wallet paid for a trade whose result went to another wallet.
      title = a.paidForOther ? `Swapped ${a.token ? a.token.symbol : 'SOL'}` : `Sent ${a.token ? a.token.symbol : 'SOL'}`
      detail = a.paidForOther ? `${tok}${on}. What it got went to another wallet` : tok
      amount = `-${tok}`
      tone = 'fail'
      break
    case 'failed':
      title = 'Failed transaction'
      detail = a.fee ? `Nothing moved; the network fee was ${formatAmount(a.fee)} SOL` : 'Nothing moved'
      break
    case 'unread':
      title = 'Details not loaded'
      detail = 'Solana did not send them in time. Pull down to try again, or tap to see it on Solscan'
      break
    case 'other':
      if (a.roundTrip) {
        title = `Trade${on}`
        detail = 'This wallet ended with the same balances: arbitrage, or a trade it ran for another wallet'
      } else if (a.zeroTransfer) {
        title = 'Zero-value transfer'
        detail = 'Nothing moved. Often spam that plants a lookalike address: never copy an address from history'
      } else if (a.nftDrop) {
        title = 'Unrequested NFT'
        detail = 'Someone dropped a collectible here. These are mostly spam: do not open links in them'
      } else if (a.rentBack) {
        title = 'Closed empty token accounts'
        detail = `${formatAmount(a.rentBack)} SOL of account rent came back`
        amount = `+${formatAmount(a.rentBack)} SOL`
        tone = 'pass'
      }
      break
  }
  return { amount, detail, title, tone }
}
