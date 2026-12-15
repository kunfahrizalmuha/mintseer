import { useSyncExternalStore } from 'react'
import { createMMKV } from 'react-native-mmkv'

import { clearBrowserData } from '@/features/browser/data-access/browser-store'
import { setDisplayCurrency } from '@/features/scan/util/format'

// One small persisted store for app-wide settings, wallet profiles, connected apps and the activity log.
// Background tasks and widgets run in their own JS context, so every reader goes through storage.

const storage = createMMKV({ id: 'mintseer-app' })

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = storage.getString(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

type Listener = () => void
function createStore<T>(key: string, fallback: T) {
  let value = readJson(key, fallback)
  const listeners = new Set<Listener>()
  return {
    get: () => value,
    reload: () => {
      value = readJson(key, fallback)
      return value
    },
    set: (next: T) => {
      value = next
      storage.set(key, JSON.stringify(next))
      listeners.forEach((l) => l())
    },
    subscribe: (l: Listener) => {
      listeners.add(l)
      return () => {
        listeners.delete(l)
      }
    },
  }
}

// ---------- Settings ----------

export type Settings = {
  currency: string // lowercase CoinGecko code, e.g. "usd", "idr"
  currencyPerUsd: number
  hideBalances: boolean
  appLock: boolean
  alertPricePct: number
  alertLiquidityPct: number
  dailyDigest: boolean
  // Where website links open: ask each time, the Mintseer browser, or the phone's browser.
  linkOpen?: 'ask' | 'mintseer' | 'phone'
}

const DEFAULT_SETTINGS: Settings = {
  alertLiquidityPct: 25,
  alertPricePct: 10,
  appLock: false,
  currency: 'usd',
  currencyPerUsd: 1,
  dailyDigest: false,
  hideBalances: false,
}

export const settingsStore = createStore<Settings>('settings', DEFAULT_SETTINGS)
setDisplayCurrency(settingsStore.get().currency, settingsStore.get().currencyPerUsd)

export function updateSettings(patch: Partial<Settings>) {
  const next = { ...DEFAULT_SETTINGS, ...settingsStore.get(), ...patch }
  settingsStore.set(next)
  setDisplayCurrency(next.currency, next.currencyPerUsd)
}

export function useSettings(): Settings {
  const value = useSyncExternalStore(settingsStore.subscribe, settingsStore.get)
  return { ...DEFAULT_SETTINGS, ...value }
}

// ---------- Wallet profiles ----------

export type WalletProfile = {
  address: string
  label: string
  // "connected": signs through Mobile Wallet Adapter. "watch": view only, no keys anywhere. "local": created or
  // imported in Mintseer; its key is kept encrypted on this phone (see wallet/data-access/local-wallet.ts).
  kind: 'connected' | 'watch' | 'local'
  addedAt: number
}

type ProfilesState = { active: string | null; items: WalletProfile[] }
export const profilesStore = createStore<ProfilesState>('profiles', { active: null, items: [] })

function mergedKind(saved: WalletProfile['kind'], next: WalletProfile['kind']): WalletProfile['kind'] {
  if (saved === 'local' || next === 'local') return 'local'
  return saved === 'connected' ? 'connected' : next
}

export function upsertProfile(profile: Omit<WalletProfile, 'addedAt'>, makeActive = true) {
  const state = profilesStore.get()
  const existing = state.items.find((p) => p.address === profile.address)
  const items = existing
    ? state.items.map((p) =>
        p.address === profile.address
          ? // A key on this phone wins (the wallet then signs here), and a connected wallet never drops to watch-only.
            { ...p, ...profile, kind: mergedKind(p.kind, profile.kind) }
          : p,
      )
    : [...state.items, { ...profile, addedAt: Date.now() }]
  profilesStore.set({ active: makeActive ? profile.address : (state.active ?? profile.address), items })
}

export function setActiveProfile(address: string) {
  profilesStore.set({ ...profilesStore.get(), active: address })
}

export function renameProfile(address: string, label: string) {
  const state = profilesStore.get()
  profilesStore.set({ ...state, items: state.items.map((p) => (p.address === address ? { ...p, label } : p)) })
}

export function removeProfile(address: string) {
  const state = profilesStore.get()
  const items = state.items.filter((p) => p.address !== address)
  profilesStore.set({ active: state.active === address ? (items[0]?.address ?? null) : state.active, items })
}

export function useProfiles(): ProfilesState {
  return useSyncExternalStore(profilesStore.subscribe, profilesStore.get)
}

// ---------- Connected apps (sites that asked the wallet to connect from the in-app browser) ----------

// wallet is the address the site was connected with (sites connected before 1.2 have none).
export type ConnectedApp = { origin: string; name: string; firstSeen: number; lastSeen: number; wallet?: string }
export const connectedAppsStore = createStore<ConnectedApp[]>('connected-apps', [])

export function recordConnectedApp(origin: string, name: string, wallet?: string) {
  const now = Date.now()
  const list = connectedAppsStore.get()
  const existing = list.find((a) => a.origin === origin)
  connectedAppsStore.set(
    existing
      ? list.map((a) => (a.origin === origin ? { ...a, lastSeen: now, name: name || a.name, wallet: wallet ?? a.wallet } : a))
      : [{ firstSeen: now, lastSeen: now, name: name || origin, origin, wallet }, ...list],
  )
}

export function forgetConnectedApp(origin: string) {
  connectedAppsStore.set(connectedAppsStore.get().filter((a) => a.origin !== origin))
}

export function useConnectedApps(): ConnectedApp[] {
  return useSyncExternalStore(connectedAppsStore.subscribe, connectedAppsStore.get)
}

// ---------- Activity log ----------

export type LogKind =
  | 'app'
  | 'scan'
  | 'watch'
  | 'alert'
  | 'wallet'
  | 'trade'
  | 'transfer'
  | 'browser'
  | 'settings'
  | 'error'
export type LogEntry = { id: string; at: number; kind: LogKind; title: string; detail?: string }
const MAX_LOG = 300
export const logStore = createStore<LogEntry[]>('activity-log', [])

export function logEvent(kind: LogKind, title: string, detail?: string) {
  const entry: LogEntry = {
    at: Date.now(),
    detail,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind,
    title,
  }
  logStore.set([entry, ...logStore.reload()].slice(0, MAX_LOG))
}

export function clearLog() {
  logStore.set([])
}

export function useActivityLog(): LogEntry[] {
  return useSyncExternalStore(logStore.subscribe, logStore.get)
}

// ---------- Privacy ----------

export function clearAllAppData() {
  storage.clearAll()
  settingsStore.set(DEFAULT_SETTINGS)
  profilesStore.set({ active: null, items: [] })
  connectedAppsStore.set([])
  logStore.set([])
  clearBrowserData()
  setDisplayCurrency('usd', 1)
}
