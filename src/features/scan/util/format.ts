// Number and text formatting for the scan screens. Rules come from DESIGN.md: units always shown,
// explicit signs with a real minus, compact zeros for tiny prices.

const MINUS = '−'
const SUBSCRIPT_DIGITS = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉']

export function toNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : null
}

function subscript(n: number): string {
  return String(n)
    .split('')
    .map((digit) => SUBSCRIPT_DIGITS[Number(digit)] ?? digit)
    .join('')
}

// Display currency. All data arrives in USD; values are converted once, at formatting time.
const SYMBOLS: Record<string, string> = {
  aud: 'A$',
  brl: 'R$',
  cad: 'C$',
  chf: 'CHF ',
  cny: 'CN¥',
  eur: '€',
  gbp: '£',
  hkd: 'HK$',
  idr: 'Rp',
  ils: '₪',
  inr: '₹',
  jpy: '¥',
  krw: '₩',
  mxn: 'MX$',
  myr: 'RM',
  ngn: '₦',
  nzd: 'NZ$',
  php: '₱',
  pkr: 'Rs',
  rub: '₽',
  sgd: 'S$',
  thb: '฿',
  try: '₺',
  twd: 'NT$',
  uah: '₴',
  usd: '$',
  vnd: '₫',
  zar: 'R',
}
let display = { code: 'usd', perUsd: 1, symbol: '$' }

export function setDisplayCurrency(code: string, perUsd: number) {
  const lower = code.toLowerCase()
  display = { code: lower, perUsd: perUsd > 0 ? perUsd : 1, symbol: SYMBOLS[lower] ?? `${lower.toUpperCase()} ` }
}

export function getDisplayCurrency() {
  return display
}

function toDisplay(usd: number) {
  return usd * display.perUsd
}

// $0.0₅1876 for tiny prices, $1.2345 under $10, $1,284.20 above (in the display currency).
// `compact` keeps the short trader notation from four zeros on, for tight spots such as home screen widgets.
export function formatPrice(valueUsd: number | null, options: { compact?: boolean } = {}): string {
  if (valueUsd === null) return 'No price'
  const s = display.symbol
  const value = toDisplay(valueUsd)
  if (value === 0) return `${s}0`
  if (value >= 10) return `${s}${value.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
  if (value >= 0.01)
    return `${s}${value.toLocaleString('en-US', { maximumFractionDigits: 4, minimumFractionDigits: 2 })}`
  const exponent = Math.floor(Math.log10(value))
  const zeros = -exponent - 1
  const digits = Math.round(value * 10 ** (-exponent + 3))
    .toString()
    .slice(0, 4)
  // Plain decimals read naturally ($0.00007302). The compact trader notation ($0.0 with a small 4) is kept only for
  // prices so small that the zeros would no longer fit.
  if (zeros < (options.compact ? 4 : 8)) return `${s}0.${'0'.repeat(zeros)}${digits}`
  return `${s}0.0${subscript(zeros)}${digits}`
}

// Summary money: $1.3M, $184K, $950 (in the display currency).
export function formatUsd(valueUsd: number | null): string {
  if (valueUsd === null) return 'Unknown'
  const s = display.symbol
  const value = toDisplay(valueUsd)
  const abs = Math.abs(value)
  const sign = value < 0 ? MINUS : ''
  if (abs >= 1e12) return `${sign}${s}${(abs / 1e12).toFixed(2)}T`
  if (abs >= 1e9) return `${sign}${s}${(abs / 1e9).toFixed(abs >= 1e10 ? 1 : 2)}B`
  if (abs >= 1e6) return `${sign}${s}${(abs / 1e6).toFixed(abs >= 1e7 ? 1 : 2)}M`
  if (abs >= 1e3) return `${sign}${s}${(abs / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}K`
  return `${sign}${s}${abs.toFixed(abs >= 100 ? 0 : 2)}`
}

// Money inside a sentence: "$1.3 million", "$184,000" (in the display currency).
export function formatUsdWords(valueUsd: number | null): string {
  if (valueUsd === null) return 'an unknown amount'
  const s = display.symbol
  const value = toDisplay(valueUsd)
  if (value >= 1e12) return `${s}${(value / 1e12).toFixed(1)} trillion`
  if (value >= 1e9) return `${s}${(value / 1e9).toFixed(1)} billion`
  if (value >= 1e6) return `${s}${(value / 1e6).toFixed(1)} million`
  if (value >= 1e4) return `${s}${Math.round(value / 1e3).toLocaleString('en-US')},000`
  return `${s}${Math.round(value).toLocaleString('en-US')}`
}

export function formatPercent(value: number | null, digits = 1): string {
  if (value === null) return 'Unknown'
  const abs = Math.abs(value)
  const shown = abs > 0 && abs < 0.1 ? abs.toFixed(2) : abs.toFixed(abs >= 100 ? 0 : digits)
  return `${value < 0 ? MINUS : ''}${shown}%`
}

export function formatSignedPercent(value: number | null): string {
  if (value === null) return 'n/a'
  if (value === 0) return '0.0%'
  return `${value > 0 ? '+' : MINUS}${formatPercent(Math.abs(value))}`
}

export function formatCount(value: number | null): string {
  if (value === null) return 'Unknown'
  if (value >= 1e6) return `${(value / 1e6).toFixed(2)}M`
  if (value >= 1e4) return `${(value / 1e3).toFixed(1)}K`
  return value.toLocaleString('en-US')
}

export function formatAge(fromIso: string | null, now = Date.now()): string {
  if (!fromIso) return 'unknown'
  const ms = now - new Date(fromIso).getTime()
  if (!Number.isFinite(ms) || ms < 0) return 'unknown'
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 1) return 'under a minute'
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'}`
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return `${hours} hour${hours === 1 ? '' : 's'}`
  const days = Math.floor(hours / 24)
  if (days < 60) return `${days} days`
  const months = Math.floor(days / 30)
  if (months < 24) return `${months} months`
  return `${(days / 365).toFixed(1)} years`
}

// Compact age for list rows: 45s, 12m, 5h, 3d, 4mo, 2y.
export function formatShortAge(fromIso: string | null, now = Date.now()): string {
  if (!fromIso) return ''
  const seconds = Math.floor((now - new Date(fromIso).getTime()) / 1000)
  if (!Number.isFinite(seconds) || seconds < 0) return ''
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
  if (seconds < 172_800) return `${Math.floor(seconds / 3600)}h`
  if (seconds < 5_184_000) return `${Math.floor(seconds / 86_400)}d`
  if (seconds < 63_072_000) return `${Math.floor(seconds / 2_592_000)}mo`
  return `${Math.floor(seconds / 31_536_000)}y`
}

export function shortAddress(address: string): string {
  return address.length > 12 ? `${address.slice(0, 4)}...${address.slice(-4)}` : address
}
