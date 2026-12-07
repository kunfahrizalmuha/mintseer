import { useCallback, useSyncExternalStore } from 'react'
import { createMMKV } from 'react-native-mmkv'

import type { RiskLevel } from '@/features/scan/util/risk-score'

export type RecentScan = {
  mint: string
  symbol: string
  name: string
  imageUrl: string | null
  level: RiskLevel
  score: number
  scannedAt: number
  priceUsd?: number | null
  liquidityUsd?: number | null
  holders?: number | null
  // Check statuses heaviest first, one letter each (p, w, f, u), for the assay ring around the logo.
  ring?: string
}

const MAX_RECENT = 12
const KEY = 'recent-scans'
const storage = createMMKV({ id: 'mintseer-scans' })
const listeners = new Set<() => void>()

let snapshot: RecentScan[] = read()

function read(): RecentScan[] {
  try {
    const raw = storage.getString(KEY)
    return raw ? (JSON.parse(raw) as RecentScan[]) : []
  } catch {
    return []
  }
}

function write(next: RecentScan[]) {
  snapshot = next
  storage.set(KEY, JSON.stringify(next))
  listeners.forEach((listener) => listener())
}

export function rememberScan(scan: RecentScan) {
  write([scan, ...snapshot.filter((item) => item.mint !== scan.mint)].slice(0, MAX_RECENT))
}

export function getRecentScan(mint: string): RecentScan | undefined {
  return snapshot.find((item) => item.mint === mint)
}

export function clearRecentScans() {
  write([])
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// The ring of the token's latest check, or undefined when it was never checked on this phone.
export function useRecentRing(mint: string | null | undefined): string | undefined {
  return useSyncExternalStore(subscribe, () => (mint ? snapshot.find((item) => item.mint === mint)?.ring : undefined))
}

export function useRecentScans(): RecentScan[] {
  const subscribe = useCallback((listener: () => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, [])
  return useSyncExternalStore(subscribe, () => snapshot)
}
