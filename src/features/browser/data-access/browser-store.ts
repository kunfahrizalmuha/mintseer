import { useSyncExternalStore } from 'react'
import { createMMKV } from 'react-native-mmkv'

// Browser tabs, recent sites and bookmarks, kept on the phone only.

export type BrowserTab = {
  id: string
  url: string | null
  title: string
  icon: string | null
  thumb: string | null
  at: number
}
export type SiteEntry = { url: string; origin: string; title: string; icon: string | null; at: number }

type State = { tabs: BrowserTab[]; activeId: string; recents: SiteEntry[]; bookmarks: SiteEntry[] }

const MAX_TABS = 12
const MAX_RECENTS = 20
const MAX_BOOKMARKS = 50
const KEY = 'browser'

const storage = createMMKV({ id: 'mintseer-browser' })

function blankTab(url: string | null = null): BrowserTab {
  return { at: Date.now(), icon: null, id: Math.random().toString(36).slice(2, 10), thumb: null, title: '', url }
}

function initial(): State {
  const tab = blankTab()
  return { activeId: tab.id, bookmarks: [], recents: [], tabs: [tab] }
}

function load(): State {
  try {
    const raw = storage.getString(KEY)
    const state = raw ? (JSON.parse(raw) as State) : null
    if (state?.tabs?.length && state.tabs.some((t) => t.id === state.activeId)) return state
  } catch {
    // A damaged record starts the browser fresh.
  }
  return initial()
}

let state = load()
const listeners = new Set<() => void>()

function set(next: State) {
  state = next
  storage.set(KEY, JSON.stringify(next))
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useBrowser(): State {
  return useSyncExternalStore(subscribe, () => state)
}

export function originOf(url: string): string {
  try {
    return new URL(url).origin
  } catch {
    return url
  }
}

export function hostOf(url: string | null): string {
  if (!url) return ''
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export function newTab(url: string | null = null) {
  const tab = blankTab(url)
  // When the tab limit is reached, the tab used longest ago makes room.
  const kept = [...state.tabs].sort((a, b) => b.at - a.at).slice(0, MAX_TABS - 1)
  const tabs = state.tabs.filter((t) => kept.includes(t))
  set({ ...state, activeId: tab.id, tabs: [...tabs, tab] })
  return tab.id
}

export function selectTab(id: string) {
  set({ ...state, activeId: id, tabs: state.tabs.map((t) => (t.id === id ? { ...t, at: Date.now() } : t)) })
}

export function closeTab(id: string) {
  const index = state.tabs.findIndex((t) => t.id === id)
  const tabs = state.tabs.filter((t) => t.id !== id)
  if (!tabs.length) {
    const tab = blankTab()
    set({ ...state, activeId: tab.id, tabs: [tab] })
    return
  }
  const activeId = state.activeId === id ? tabs[Math.max(0, index - 1)].id : state.activeId
  set({ ...state, activeId, tabs })
}

export function closeAllTabs() {
  const tab = blankTab()
  set({ ...state, activeId: tab.id, tabs: [tab] })
}

export function updateTab(id: string, patch: Partial<Omit<BrowserTab, 'id'>>) {
  const current = state.tabs.find((t) => t.id === id)
  if (!current) return
  const changed = (Object.keys(patch) as (keyof typeof patch)[]).some((key) => patch[key] !== current[key])
  if (!changed) return
  set({ ...state, tabs: state.tabs.map((t) => (t.id === id ? { ...t, ...patch } : t)) })
}

// One entry per site: visiting a page again moves the site to the top.
export function recordVisit(url: string, title: string, icon: string | null) {
  if (!/^https?:/i.test(url)) return
  const origin = originOf(url)
  const previous = state.recents.find((r) => r.origin === origin)
  const entry: SiteEntry = {
    at: Date.now(),
    icon: icon ?? previous?.icon ?? null,
    origin,
    title: title || previous?.title || hostOf(url),
    url,
  }
  set({ ...state, recents: [entry, ...state.recents.filter((r) => r.origin !== origin)].slice(0, MAX_RECENTS) })
}

export function setSiteIcon(url: string, icon: string, title?: string) {
  const origin = originOf(url)
  const patch = (list: SiteEntry[]) =>
    list.map((r) => (r.origin === origin ? { ...r, icon, title: title || r.title } : r))
  set({ ...state, bookmarks: patch(state.bookmarks), recents: patch(state.recents) })
}

export function removeRecent(origin: string) {
  set({ ...state, recents: state.recents.filter((r) => r.origin !== origin) })
}

export function clearRecents() {
  set({ ...state, recents: [] })
}

export function isBookmarked(url: string | null): boolean {
  return Boolean(url && state.bookmarks.some((b) => b.origin === originOf(url)))
}

// Returns true when the site is now bookmarked.
export function toggleBookmark(url: string, title: string, icon: string | null): boolean {
  const origin = originOf(url)
  if (state.bookmarks.some((b) => b.origin === origin)) {
    set({ ...state, bookmarks: state.bookmarks.filter((b) => b.origin !== origin) })
    return false
  }
  const entry: SiteEntry = { at: Date.now(), icon, origin, title: title || hostOf(url), url }
  set({ ...state, bookmarks: [entry, ...state.bookmarks].slice(0, MAX_BOOKMARKS) })
  return true
}

export function clearBrowserData() {
  set(initial())
}

// True the first time a site shows its wallet list, so the "pick Mintseer" hint appears once per site.
export function takeWalletHint(origin: string): boolean {
  const key = `wallet-hint:${origin}`
  if (storage.getBoolean(key)) return false
  storage.set(key, true)
  return true
}
