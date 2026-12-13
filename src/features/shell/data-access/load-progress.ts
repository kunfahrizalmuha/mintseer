import { useSyncExternalStore } from 'react'

// Live progress of a slow read (a wallet, its history, a token check), so the loading card can show what is
// finished and what is still running instead of a blank placeholder. Keyed by what is being read, so any screen
// showing the same read sees the same progress.

export type LoadProgress = { done: readonly string[]; count: number; total: number }

const EMPTY: LoadProgress = { count: 0, done: [], total: 0 }
const entries = new Map<string, LoadProgress>()
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function startProgress(key: string) {
  entries.set(key, EMPTY)
  emit()
  return {
    // A step that finished.
    done(step: string) {
      const entry = entries.get(key) ?? EMPTY
      if (entry.done.includes(step)) return
      entries.set(key, { ...entry, done: [...entry.done, step] })
      emit()
    },
    // How far a counted step is, such as transactions read so far.
    count(count: number, total: number) {
      const entry = entries.get(key) ?? EMPTY
      entries.set(key, { ...entry, count, total })
      emit()
    },
  }
}

export function useLoadProgress(key: string): LoadProgress {
  return useSyncExternalStore(subscribe, () => entries.get(key) ?? EMPTY)
}
