import type { TokenFacts } from '@/features/scan/data-access/token-facts'
import type { MintExtensionFinding } from '@/features/scan/data-access/read-mint-account'

import { holderKind } from '@/features/scan/util/holder-kind'

import { formatAge, formatPercent, formatUsdWords, toNumber } from './format'

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'unknown'
export type CheckGroup = 'safety' | 'trading' | 'holders' | 'background'

export type RiskCheck = {
  key: string
  group: CheckGroup
  label: string
  status: CheckStatus
  detail: string
  // Short reason for the headline when this check decides the verdict.
  reason?: string
  weight: number
  critical: boolean
}

// Weights and thresholds follow a fixed, published rule set: a failed check adds its weight to the risk
// score, a caution adds a third of it, a check without data adds nothing.
export const WEIGHTS = {
  activity: 8,
  authenticity: 30,
  concentration: 15,
  depth: 12,
  dev_holding: 15,
  flow: 8,
  freeze_authority: 25,
  gt_score: 10,
  holder_trend: 8,
  honeypot: 40,
  liquidity: 25,
  listing: 6,
  mint_authority: 30,
  pool_age: 15,
  price_gap: 15,
  sell_route: 35,
  socials: 6,
  token_program: 30,
  wash: 12,
} as const

type RuleKey = keyof typeof WEIGHTS

const CRITICAL: RuleKey[] = [
  'mint_authority',
  'freeze_authority',
  'token_program',
  'honeypot',
  'sell_route',
  'authenticity',
]

// Large regulated tokens (USDC, PYUSD) keep mint and freeze powers on purpose; that is noted, not failed.
const ISSUER_TOKEN_MIN_CAP_USD = 1_000_000_000

function make(
  key: RuleKey,
  group: CheckGroup,
  label: string,
  status: CheckStatus,
  detail: string,
  reason?: string,
): RiskCheck {
  return { critical: CRITICAL.includes(key), detail, group, key, label, reason, status, weight: WEIGHTS[key] }
}

const WSOL_MINT = 'So11111111111111111111111111111111111111112'
const MIN_TRADES_FOR_WASH_CHECK = 20

function isLargeListedIssuerToken(f: TokenFacts): boolean {
  const cap = f.marketCapUsd ?? f.fdvUsd ?? 0
  return Boolean(f.coingeckoCoinId) && cap >= ISSUER_TOKEN_MIN_CAP_USD
}

// For SOL and dollar coins the biggest holders are exchanges and pools, and trades flow both ways by design.
function holderAndFlowChecksApply(f: TokenFacts): boolean {
  return !f.isStablecoin && f.mint !== WSOL_MINT
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1)
}

function sourceNote(f: TokenFacts): string {
  return f.security.authoritySource === 'chain' ? 'Read on Solana.' : 'From CoinGecko; Solana could not be read.'
}

function mintAuthority(f: TokenFacts): RiskCheck {
  const s = f.symbol
  const label = 'Printing new tokens'
  switch (f.security.mintAuthority) {
    case 'revoked':
      return make('mint_authority', 'safety', label, 'pass', `Nobody can create more ${s}. ${sourceNote(f)}`)
    case 'active':
      if (isLargeListedIssuerToken(f)) {
        return make(
          'mint_authority',
          'safety',
          label,
          'warn',
          `The issuer can still create more ${s}. That is normal for large regulated tokens such as USDC.`,
        )
      }
      // A program-derived address cannot sign by itself: only the program's own rules can create more, as with
      // staking rewards (the Seeker token works this way) or liquid staking. Worth knowing, not a red flag.
      if (f.security.mintAuthorityBy === 'program') {
        return make(
          'mint_authority',
          'safety',
          label,
          'warn',
          `New ${s} can only be created by a program, under its own rules (for example staking rewards), not by a person at will. ${sourceNote(f)}`,
        )
      }
      return make(
        'mint_authority',
        'safety',
        label,
        'fail',
        `Someone can still create more ${s}, which can make yours worth less. ${sourceNote(f)}`,
        `someone can still create more ${s}`,
      )
    default:
      return make('mint_authority', 'safety', label, 'unknown', 'Neither Solana nor CoinGecko answered this check.')
  }
}

function freezeAuthority(f: TokenFacts): RiskCheck {
  const s = f.symbol
  const label = 'Freezing your tokens'
  switch (f.security.freezeAuthority) {
    case 'revoked':
      return make(
        'freeze_authority',
        'safety',
        label,
        'pass',
        `Nobody can freeze ${s} in your wallet. ${sourceNote(f)}`,
      )
    case 'active':
      if (isLargeListedIssuerToken(f)) {
        return make(
          'freeze_authority',
          'safety',
          label,
          'warn',
          `The issuer can freeze ${s} in a wallet. That is normal for large regulated tokens such as USDC.`,
        )
      }
      if (f.security.freezeAuthorityBy === 'program') {
        return make(
          'freeze_authority',
          'safety',
          label,
          'warn',
          `Only a program, under its own rules, can freeze ${s} in a wallet; no single person holds that power. ${sourceNote(f)}`,
        )
      }
      return make(
        'freeze_authority',
        'safety',
        label,
        'fail',
        `Its maker can freeze ${s} in your wallet so you cannot sell. ${sourceNote(f)}`,
        `its maker can freeze ${s} in your wallet`,
      )
    default:
      return make('freeze_authority', 'safety', label, 'unknown', 'Neither Solana nor CoinGecko answered this check.')
  }
}

function describeFinding(finding: MintExtensionFinding, s: string): string {
  switch (finding.kind) {
    case 'permanent_delegate':
      return `Its maker can move ${s} out of any wallet.`
    case 'default_frozen':
      return `New holders of ${s} start frozen until its maker unlocks them.`
    case 'non_transferable':
      return `${s} cannot be sent or sold at all.`
    case 'paused':
      return `Transfers of ${s} are paused right now.`
    case 'pausable':
      return `Its maker can pause all transfers, sales included.`
    case 'transfer_fee':
      return `Every transfer of ${s} pays a ${formatPercent((finding.feeBps ?? 0) / 100)} fee to its maker.`
    case 'transfer_hook':
      return `A program checks every transfer of ${s} and could block a sale.`
  }
}

function tokenProgram(f: TokenFacts): RiskCheck {
  const s = f.symbol
  const label = 'Hidden token rules'
  const findings = f.security.findings
  if (findings === null)
    return make('token_program', 'safety', label, 'unknown', 'The mint account on Solana could not be read.')
  // Large regulated issuers (PYUSD) keep a permanent delegate for compliance seizures: noted, not failed.
  const issuer = isLargeListedIssuerToken(f)
  const severityOf = (x: MintExtensionFinding) => (issuer && x.kind === 'permanent_delegate' ? 'warn' : x.severity)
  const fails = findings.filter((x) => severityOf(x) === 'fail')
  const warns = findings.filter((x) => severityOf(x) === 'warn')
  const text = [...fails, ...warns].map((x) => describeFinding(x, s)).join(' ')
  if (fails.length) {
    return make(
      'token_program',
      'safety',
      label,
      'fail',
      text,
      lowerFirst(describeFinding(fails[0]!, s).replace(/\.$/, '')),
    )
  }
  if (warns.length) {
    const note =
      issuer && findings.some((x) => x.kind === 'permanent_delegate')
        ? ' That is normal for large regulated tokens.'
        : ''
    return make('token_program', 'safety', label, 'warn', `${text}${note}`)
  }
  if (f.security.program === 'token-2022') {
    return make('token_program', 'safety', label, 'pass', `${s} uses Token-2022 with no risky rules switched on.`)
  }
  return make(
    'token_program',
    'safety',
    label,
    'pass',
    `${s} is a standard Solana token with no hidden transfer rules.`,
  )
}

function honeypot(f: TokenFacts): RiskCheck {
  const s = f.symbol
  const label = 'Honeypot test'
  if (f.security.honeypot === 'yes') {
    return make(
      'honeypot',
      'safety',
      label,
      'fail',
      `CoinGecko flags ${s} as a honeypot: you may be able to buy it but not sell it.`,
      'it is flagged as a honeypot',
    )
  }
  if (f.security.honeypot === 'no')
    return make('honeypot', 'safety', label, 'pass', "CoinGecko's honeypot screen found no problem.")
  return make('honeypot', 'safety', label, 'unknown', `CoinGecko has not tested ${s} for honeypot behavior.`)
}

function sellRoute(f: TokenFacts): RiskCheck {
  const s = f.symbol
  const label = 'Selling it back'
  const j = f.jupiter
  switch (j.status) {
    case 'not_applicable':
      return make(
        'sell_route',
        'trading',
        label,
        'pass',
        'SOL is what every other token is priced in, so it always sells.',
      )
    case 'unavailable':
      return make('sell_route', 'trading', label, 'unknown', 'Swap quotes could not be fetched right now.')
    case 'no_buy_route':
      return make(
        'sell_route',
        'trading',
        label,
        'fail',
        `No swap route can buy ${s} with 1 SOL right now, so you could not trade it.`,
        `${s} cannot be traded right now`,
      )
    case 'no_sell_route':
      return make(
        'sell_route',
        'trading',
        label,
        'fail',
        `You can buy ${s}, but no swap route can sell it back right now.`,
        `nobody can sell ${s} back right now`,
      )
    case 'ok': {
      const cost = Math.max(0, j.roundTripPct)
      const base = `Buying 1 SOL of ${s} and selling it straight back loses ${formatPercent(cost)}.`
      if (cost >= 25)
        return make(
          'sell_route',
          'trading',
          label,
          'fail',
          `${base} You would lose a quarter or more.`,
          `getting in and out costs ${formatPercent(cost)}`,
        )
      if (cost >= 8) return make('sell_route', 'trading', label, 'warn', `${base} That is expensive.`)
      return make(
        'sell_route',
        'trading',
        label,
        'pass',
        `${base} ${cost < 0.5 ? 'That is cheap.' : 'That is a fair price.'}`,
      )
    }
  }
}

function liquidity(f: TokenFacts): RiskCheck {
  const s = f.symbol
  const label = 'Money in trading pools'
  const usd = f.liquidityUsd
  if (usd === null)
    return make('liquidity', 'trading', label, 'unknown', 'CoinGecko did not report pool money for this token.')
  const base = `${formatUsdWords(usd)} sits in ${s}'s trading pools.`
  if (usd < 10_000)
    return make(
      'liquidity',
      'trading',
      label,
      'fail',
      `${base} That is very little: even small sales push the price down.`,
      `only ${formatUsdWords(usd)} is in its pools`,
    )
  if (usd < 100_000)
    return make('liquidity', 'trading', label, 'warn', `${base} Larger sales will push the price down.`)
  return make('liquidity', 'trading', label, 'pass', base)
}

function depth(f: TokenFacts): RiskCheck {
  const label = 'Price impact of a buy'
  const j = f.jupiter
  if (j.status === 'not_applicable') return make('depth', 'trading', label, 'pass', 'Not needed for SOL itself.')
  if (j.status !== 'ok' || j.priceImpactPct === null)
    return make('depth', 'trading', label, 'unknown', 'No swap quote to measure the impact.')
  const pct = Math.abs(j.priceImpactPct)
  const base = `A 1 SOL buy moves the price ${formatPercent(pct, 2)}.`
  if (pct >= 5)
    return make(
      'depth',
      'trading',
      label,
      'fail',
      `${base} The pools are too thin for that size.`,
      `a 1 SOL buy moves the price ${formatPercent(pct, 1)}`,
    )
  if (pct >= 1) return make('depth', 'trading', label, 'warn', `${base} Buy in smaller pieces.`)
  return make('depth', 'trading', label, 'pass', base)
}

function priceGap(f: TokenFacts): RiskCheck {
  const label = 'Swap price versus market'
  const j = f.jupiter
  if (j.status === 'not_applicable') return make('price_gap', 'trading', label, 'pass', 'Not needed for SOL itself.')
  if (j.status !== 'ok' || j.priceGapPct === null)
    return make('price_gap', 'trading', label, 'unknown', 'No swap quote or market price to compare.')
  const gap = j.priceGapPct
  const base = `A swap now pays ${formatPercent(Math.abs(gap))} ${gap >= 0 ? 'more' : 'less'} than CoinGecko's price.`
  if (Math.abs(gap) >= 10)
    return make(
      'price_gap',
      'trading',
      label,
      'fail',
      `${base} Something is off with this market.`,
      `swap prices are ${formatPercent(Math.abs(gap))} off the market`,
    )
  if (Math.abs(gap) >= 3) return make('price_gap', 'trading', label, 'warn', base)
  return make('price_gap', 'trading', label, 'pass', base)
}

function activity(f: TokenFacts): RiskCheck {
  const label = 'Trading activity'
  const volume = f.volume24hUsd
  if (volume === null) return make('activity', 'trading', label, 'unknown', 'CoinGecko did not report 24 hour volume.')
  const turnover = f.liquidityUsd ? volume / f.liquidityUsd : null
  const base = `${formatUsdWords(volume)} traded in the last 24 hours.`
  if (volume < 5_000) return make('activity', 'trading', label, 'warn', `${base} Very few people are trading it.`)
  if (turnover !== null && turnover > 25) {
    return make(
      'activity',
      'trading',
      label,
      'warn',
      `${base} That is ${Math.round(turnover)} times the money in its pools, a sign of bots or a frenzy.`,
    )
  }
  return make('activity', 'trading', label, 'pass', base)
}

function flow(f: TokenFacts): RiskCheck {
  const label = 'Buyers versus sellers'
  if (!holderAndFlowChecksApply(f)) {
    return make(
      'flow',
      'trading',
      label,
      'pass',
      `Does not apply to ${f.symbol}: it is traded both ways all day by design.`,
    )
  }
  const tx = f.mainPool?.tx24h
  const total = tx ? tx.buys + tx.sells : 0
  if (!tx || total === 0)
    return make('flow', 'trading', label, 'unknown', 'No trades in the main pool over the last 24 hours.')
  const buyShare = (tx.buys / total) * 100
  const base = `In the main pool, ${formatPercent(buyShare, 0)} of the last 24 hours' ${total.toLocaleString('en-US')} trades were buys.`
  if (buyShare < 35) return make('flow', 'trading', label, 'warn', `${base} Sellers are in control.`)
  return make('flow', 'trading', label, 'pass', base)
}

function wash(f: TokenFacts): RiskCheck {
  const label = 'Real or fake trading'
  const t = f.trades
  if (!t) return make('wash', 'trading', label, 'unknown', 'No recent trades to study.')
  if (t.count < MIN_TRADES_FOR_WASH_CHECK) {
    return make('wash', 'trading', label, 'unknown', `Only ${t.count} recent trades, too few to judge.`)
  }
  const base = `In the last ${t.count} trades, the 3 busiest wallets made ${formatPercent(t.top3WalletSharePct, 0)} of the volume and wallets that both bought and sold made ${formatPercent(t.bothSidesSharePct, 0)}.`
  const suspicious = t.top3WalletSharePct > 50 || t.bothSidesSharePct > 60
  if (suspicious && (f.liquidityUsd ?? 0) < 1_000_000) {
    return make('wash', 'trading', label, 'warn', `${base} Much of the trading may be bots trading with themselves.`)
  }
  return make('wash', 'trading', label, 'pass', base)
}

// Shares of the top 10 held by personal wallets and by program accounts, from CoinGecko's top holder list.
function holderSplit(f: TokenFacts): { personal: number; program: number } | null {
  const top = f.holders.top ?? []
  if (top.length < 3) return null
  let personal = 0
  let program = 0
  for (const h of top.slice(0, 10)) {
    const pct = toNumber(h.percentage) ?? 0
    const kind = holderKind(h.address)
    if (kind === 'program') program += pct
    else if (kind === 'wallet') personal += pct
    else return null
  }
  return { personal, program }
}

function concentration(f: TokenFacts): RiskCheck {
  const s = f.symbol
  const label = 'Big holders'
  if (!holderAndFlowChecksApply(f)) {
    return make(
      'concentration',
      'holders',
      label,
      'pass',
      `Does not apply to ${s}: its largest holders are exchanges and pools.`,
    )
  }
  const top10 = f.holders.distribution?.top10 ?? null
  if (top10 === null)
    return make('concentration', 'holders', label, 'unknown', 'CoinGecko has no holder breakdown for this token.')
  // Program accounts (trading pools, staking vaults, shared vaults) are not one person who can sell. Split the top
  // 10 into those and personal wallets, and judge the personal share.
  const split = holderSplit(f)
  if (split && split.program >= 1) {
    const personal = split.personal
    const text = `The 10 largest holders have ${formatPercent(top10, 0)} of ${s}: ${formatPercent(split.program, 0)} sits in program accounts such as staking, trading pools or shared vaults, and ${formatPercent(personal, 0)} in personal wallets.`
    if (personal > 60)
      return make(
        'concentration',
        'holders',
        label,
        'fail',
        `${text} If a few of them sell, the price can drop fast.`,
        `10 personal wallets hold ${formatPercent(personal, 0)} of it`,
      )
    if (personal > 35 || split.program > 50) {
      const why = personal > 35 ? '' : ' Whoever controls those programs decides when that part can move.'
      return make('concentration', 'holders', label, 'warn', `${text}${why}`)
    }
    return make('concentration', 'holders', label, 'pass', text)
  }
  const base = `The 10 largest wallets hold ${formatPercent(top10, 0)} of ${s}. Some may be exchanges or pools.`
  if (top10 > 60)
    return make(
      'concentration',
      'holders',
      label,
      'fail',
      `${base} If a few of them sell, the price can drop fast.`,
      `10 wallets hold ${formatPercent(top10, 0)} of it`,
    )
  if (top10 > 35) return make('concentration', 'holders', label, 'warn', base)
  return make('concentration', 'holders', label, 'pass', base)
}

function devHolding(f: TokenFacts): RiskCheck {
  const s = f.symbol
  const label = "Creator's share"
  const pct = f.creator.holdingPct
  if (pct === null)
    return make('dev_holding', 'holders', label, 'unknown', "CoinGecko does not know the creator's wallet.")
  const base = `The wallet that created ${s} holds ${formatPercent(pct)} of it.`
  if (pct > 20)
    return make(
      'dev_holding',
      'holders',
      label,
      'fail',
      `${base} The creator could crash the price by selling.`,
      `its creator holds ${formatPercent(pct)} of it`,
    )
  if (pct > 5) return make('dev_holding', 'holders', label, 'warn', base)
  return make('dev_holding', 'holders', label, 'pass', base)
}

function holderTrend(f: TokenFacts): RiskCheck {
  const label = 'Holders joining or leaving'
  const change = f.holders.change7dPct
  if (change === null || f.holders.count7dAgo === null || f.holders.count === null) {
    return make('holder_trend', 'holders', label, 'unknown', 'Not enough holder history yet.')
  }
  const base = `Holders went from ${f.holders.count7dAgo.toLocaleString('en-US')} to ${f.holders.count.toLocaleString('en-US')} in 7 days (${change >= 0 ? '+' : '−'}${formatPercent(Math.abs(change))}).`
  if (change < -3) return make('holder_trend', 'holders', label, 'warn', `${base} People are leaving.`)
  return make('holder_trend', 'holders', label, 'pass', base)
}

function gtScore(f: TokenFacts): RiskCheck {
  const label = 'Trust score'
  const score = f.trust.gtScore
  if (score === null)
    return make('gt_score', 'background', label, 'unknown', 'GeckoTerminal has not scored this token.')
  const base = `GeckoTerminal scores this token's track record ${Math.round(score)} out of 100.`
  if (score < 30)
    return make(
      'gt_score',
      'background',
      label,
      'fail',
      `${base} That is poor.`,
      `its trust score is ${Math.round(score)} out of 100`,
    )
  if (score < 55) return make('gt_score', 'background', label, 'warn', base)
  return make('gt_score', 'background', label, 'pass', base)
}

function poolAge(f: TokenFacts): RiskCheck {
  const s = f.symbol
  const label = 'Token age'
  if (!f.firstTradedAt)
    return make('pool_age', 'background', label, 'unknown', 'The first trading pool date is not known.')
  const hours = (f.fetchedAt - new Date(f.firstTradedAt).getTime()) / 3_600_000
  const base = `${s} started trading ${formatAge(f.firstTradedAt, f.fetchedAt)} ago.`
  if (hours < 6)
    return make(
      'pool_age',
      'background',
      label,
      'fail',
      `${base} Most brand-new tokens stop trading within days.`,
      `it started trading ${formatAge(f.firstTradedAt, f.fetchedAt)} ago`,
    )
  if (hours < 72) return make('pool_age', 'background', label, 'warn', `${base} It has little history yet.`)
  return make('pool_age', 'background', label, 'pass', base)
}

function listing(f: TokenFacts): RiskCheck {
  const s = f.symbol
  const label = 'Listed on CoinGecko'
  if (f.coingeckoCoinId) return make('listing', 'background', label, 'pass', `${s} has its own CoinGecko page.`)
  return make('listing', 'background', label, 'warn', `${s} is not listed on CoinGecko yet. Most new tokens are not.`)
}

function socials(f: TokenFacts): RiskCheck {
  const label = 'Website and socials'
  const found = [
    f.socials.websites.length ? 'a website' : null,
    f.socials.twitter ? 'X' : null,
    f.socials.telegram ? 'Telegram' : null,
    f.socials.discord ? 'Discord' : null,
  ].filter(Boolean)
  if (found.length === 0)
    return make('socials', 'background', label, 'warn', 'No website or social accounts are listed.')
  return make(
    'socials',
    'background',
    label,
    'pass',
    `Lists ${found.join(', ')}. Links are below; check they are real.`,
  )
}

function authenticity(f: TokenFacts): RiskCheck {
  const s = f.symbol
  const label = 'Real token or copycat'
  const l = f.lookalikes
  if (l.status === 'unavailable')
    return make('authenticity', 'background', label, 'unknown', 'The name search could not run.')
  if (l.listedTwin) {
    return make(
      'authenticity',
      'background',
      label,
      'fail',
      `This is not the ${s} listed on CoinGecko. The listed one is ${l.listedTwin.name} at another address.`,
      `it may be a copy of the real ${s}`,
    )
  }
  if (l.biggerCopy) {
    return make(
      'authenticity',
      'background',
      label,
      'fail',
      `Another token called ${s} has ${Math.round(l.biggerCopy.ratio)} times more money in its pools. This one may be a copy.`,
      `it may be a copy of a bigger ${s}`,
    )
  }
  if (f.coingeckoCoinId)
    return make('authenticity', 'background', label, 'pass', `This is the ${s} listed on CoinGecko.`)
  if (l.unlistedCopies > 0) {
    return make(
      'authenticity',
      'background',
      label,
      'warn',
      `${l.unlistedCopies} other unlisted token${l.unlistedCopies === 1 ? '' : 's'} also use${l.unlistedCopies === 1 ? 's' : ''} the name ${s}. Check the address with the project.`,
    )
  }
  return make('authenticity', 'background', label, 'pass', `No other Solana token uses the name ${s}.`)
}

export function runChecks(f: TokenFacts): RiskCheck[] {
  return [
    mintAuthority(f),
    freezeAuthority(f),
    tokenProgram(f),
    honeypot(f),
    sellRoute(f),
    liquidity(f),
    depth(f),
    priceGap(f),
    activity(f),
    flow(f),
    wash(f),
    concentration(f),
    devHolding(f),
    holderTrend(f),
    authenticity(f),
    gtScore(f),
    poolAge(f),
    listing(f),
    socials(f),
  ]
}
