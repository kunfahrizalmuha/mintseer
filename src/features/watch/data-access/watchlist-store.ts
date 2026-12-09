import { useSyncExternalStore } from 'react'
import { createMMKV } from 'react-native-mmkv'

import type { RiskLevel } from '@/features/scan/util/risk-score'

export type WatchItem = {
  mint: string
  symbol: string
  name: string
  imageUrl: string | null
  addedAt: number
  // Risk from the last full check.
  level: RiskLevel
  score: number
  // Values when the last alert fired (or when watching started). Alerts compare against these.
  alertBase: { priceUsd: number | null; liquidityUsd: number | null; mintActive: boolean; freezeActive: boolean }
  // Latest refresh.
  last: {
    priceUsd: number | null
    liquidityUsd: number | null
    change24h: number | null
    updatedAt: number
    marketCapUsd?: number | null
  }
  // Optional targets in USD, on the price or on the market cap; each fires once, then clears.
  targets?: { above?: number | null; below?: number | null; capAbove?: number | null; capBelow?: number | null }
  // This token's own move alert: how big a move since the last alert, and in which direction. Without it the
  // app-wide default (10%, both ways) applies.
  move?: { pct: number; direction: MoveDirection }
  // Hourly closing prices of the last day, for the sparkline on widgets.
  spark?: number[]
  sparkAt?: number
  // A regular price update notification, in minutes between updates. Off when missing or 0.
  updateEveryMin?: number
  lastUpdateAt?: number
  // Set from a notification's Snooze button; no alerts for this token until then.
  snoozedUntil?: number
}

export type MoveDirection = 'both' | 'up' | 'down'

// Non-Seeker users watch up to this many tokens; Seeker Genesis Token holders have no limit.
export const FREE_WATCH_LIMIT = 5

const KEY = 'watchlist'
const SEEKER_KEY = 'seeker-verified'
const storage = createMMKV({ id: 'mintseer-watch' })
const listeners = new Set<() => void>()
let snapshot: WatchItem[] = read()

function read(): WatchItem[] {
  try {
    const raw = storage.getString(KEY)
    return raw ? (JSON.parse(raw) as WatchItem[]) : []
  } catch {
    return []
  }
}

function write(next: WatchItem[]) {
  snapshot = next
  storage.set(KEY, JSON.stringify(next))
  listeners.forEach((listener) => listener())
}

// Background tasks and the widget run in their own JS context, so they read storage, not the cached snapshot.
export function getWatchlist(): WatchItem[] {
  return read()
}

export function saveWatchlist(items: WatchItem[]) {
  write(items)
}

export function addWatch(item: WatchItem) {
  write([item, ...read().filter((x) => x.mint !== item.mint)])
}

export function updateWatch(mint: string, patch: Partial<WatchItem>) {
  write(read().map((x) => (x.mint === mint ? { ...x, ...patch } : x)))
}

// The first watched token is the one the square widget shows.
export function pinWatch(mint: string) {
  const list = read()
  const item = list.find((x) => x.mint === mint)
  if (item) write([item, ...list.filter((x) => x.mint !== mint)])
}

export function removeWatch(mint: string) {
  write(read().filter((x) => x.mint !== mint))
}

export function setSeekerVerified(value: boolean) {
  storage.set(SEEKER_KEY, value)
}

export function isSeekerVerified(): boolean {
  return storage.getBoolean(SEEKER_KEY) ?? false
}

export function canWatchMore(): boolean {
  return isSeekerVerified() || read().length < FREE_WATCH_LIMIT
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useWatchlist(): WatchItem[] {
  return useSyncExternalStore(subscribe, () => snapshot)
}

export function useIsWatched(mint: string): boolean {
  return useWatchlist().some((x) => x.mint === mint)
}
