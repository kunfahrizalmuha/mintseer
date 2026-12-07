import type { RiskCheck } from './risk-rules'

export type RiskLevel = 'Low' | 'Moderate' | 'High' | 'Critical'

export type RiskScore = {
  score: number
  level: RiskLevel
  fails: number
  warns: number
  passes: number
  unknown: number
  total: number
  criticalFail: boolean
}

export function levelFor(score: number): RiskLevel {
  if (score >= 70) return 'Critical'
  if (score >= 45) return 'High'
  if (score >= 20) return 'Moderate'
  return 'Low'
}

// Failed checks add their weight, cautions a third of it, checks without data nothing. Capped at 100.
// A failed critical check (mint, freeze, hidden rules, honeypot, sell-back, copycat) means High at least.
export function scoreChecks(checks: RiskCheck[]): RiskScore {
  let risk = 0
  let fails = 0
  let warns = 0
  let passes = 0
  let unknown = 0
  let criticalFail = false
  for (const check of checks) {
    if (check.status === 'fail') {
      risk += check.weight
      fails += 1
      if (check.critical) criticalFail = true
    } else if (check.status === 'warn') {
      risk += check.weight / 3
      warns += 1
    } else if (check.status === 'pass') {
      passes += 1
    } else {
      unknown += 1
    }
  }
  const score = Math.min(100, Math.round(risk))
  let level = levelFor(score)
  if (criticalFail && (level === 'Low' || level === 'Moderate')) level = 'High'
  return { criticalFail, fails, level, passes, score, total: checks.length, unknown, warns }
}
