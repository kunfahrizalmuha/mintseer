import type { TokenFacts } from '@/features/scan/data-access/token-facts'

import { runChecks, type RiskCheck } from './risk-rules'
import { scoreChecks, type RiskLevel, type RiskScore } from './risk-score'

export type VerdictWord = 'Looks OK' | 'Be careful' | 'Risky' | 'Avoid'

export type TokenReport = {
  facts: TokenFacts
  checks: RiskCheck[]
  score: RiskScore
  verdict: { word: VerdictWord; headline: string; watchOut: string[] }
}

export const VERDICT_WORD: Record<RiskLevel, VerdictWord> = {
  Critical: 'Avoid',
  High: 'Risky',
  Low: 'Looks OK',
  Moderate: 'Be careful',
}

function bySeverity(a: RiskCheck, b: RiskCheck): number {
  const rank = (c: RiskCheck) => (c.status === 'fail' ? 0 : 1)
  return rank(a) - rank(b) || b.weight - a.weight
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

export function buildReport(facts: TokenFacts): TokenReport {
  const checks = runChecks(facts)
  const score = scoreChecks(checks)
  const word = VERDICT_WORD[score.level]
  const problems = checks.filter((c) => c.status === 'fail' || c.status === 'warn').sort(bySeverity)
  const decider = problems.find((c) => c.status === 'fail' && c.reason)

  // The verdict word is shown on its own above the headline, so the headline never repeats it.
  let headline: string
  if (decider?.reason && (score.level === 'High' || score.level === 'Critical')) {
    headline = `${decider.reason.charAt(0).toUpperCase()}${decider.reason.slice(1)}.`
  } else if (score.fails === 0 && score.warns === 0) {
    headline = `No red flags in ${score.passes} of ${score.total} checks.`
  } else {
    const parts = [
      score.fails > 0 ? plural(score.fails, 'failed check') : null,
      score.warns > 0 ? plural(score.warns, 'warning sign') : null,
    ].filter(Boolean)
    headline = `${parts.join(' and ')} found.`.replace(/^./, (c) => c.toUpperCase())
  }

  return {
    checks,
    facts,
    score,
    verdict: { headline, watchOut: problems.slice(0, 3).map((c) => c.detail), word },
  }
}
