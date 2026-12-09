import { useSyncExternalStore } from 'react'
import { createMMKV } from 'react-native-mmkv'

// Traders the user follows. Mintseer watches their trades in the background and alerts the user, who can copy a
// trade with one tap. Nothing is traded automatically: every copy is signed in the user's own wallet.

export type TraderTrade = { tx: string; kind: 'buy' | 'sell'; mint: string; symbol: string; usd: number; at: number }

export type TraderItem = {
  address: string
  label: string
  addedAt: number
  // Alerts for this trader, and which trades are worth one.
  alerts: boolean
  minUsd: number
  kinds: 'both' | 'buy' | 'sell'
  // Time of the newest trade already seen; newer ones are new. Missing until the first check.
  lastTradeAt?: number
  recent: TraderTrade[]
}

export const MAX_TRADERS = 8

const KEY = 'traders'
const storage = createMMKV({ id: 'mintseer-watch' })
const listeners = new Set<() => void>()
let snapshot: TraderItem[] = read()

function read(): TraderItem[] {
  try {
    const raw = storage.getString(KEY)
    return raw ? (JSON.parse(raw) as TraderItem[]) : []
  } catch {
    return []
  }
}

function write(next: TraderItem[]) {
  snapshot = next
  storage.set(KEY, JSON.stringify(next))
  listeners.forEach((l) => l())
}

// Background tasks and widgets run in their own JS context, so they read storage, not the cached snapshot.
export function getTraders(): TraderItem[] {
  return read()
}

export function saveTraders(items: TraderItem[]) {
  write(items)
}

export function followTrader(address: string, label: string): 'added' | 'exists' | 'full' {
  const list = read()
  if (list.some((t) => t.address === address)) return 'exists'
  if (list.length >= MAX_TRADERS) return 'full'
  write([{ addedAt: Date.now(), address, alerts: true, kinds: 'both', label, minUsd: 100, recent: [] }, ...list])
  return 'added'
}

export function updateTrader(address: string, patch: Partial<TraderItem>) {
  write(read().map((t) => (t.address === address ? { ...t, ...patch } : t)))
}

export function unfollowTrader(address: string) {
  write(read().filter((t) => t.address !== address))
}

export function useTraders(): TraderItem[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => snapshot,
  )
}
