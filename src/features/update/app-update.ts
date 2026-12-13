import { useQuery } from '@tanstack/react-query'
import * as Application from 'expo-application'
import Constants from 'expo-constants'
import { useSyncExternalStore } from 'react'
import { createMMKV } from 'react-native-mmkv'

import { apiGet } from '@/features/api/api-client'

// In-app update notice. The proxy serves the newest release (/v1/app/latest); when its version code is above this
// build's, the home screen shows an update card and the background check sends one notification per version.

export type AppRelease = { version: string; versionCode: number; url: string; notes: string[]; publishedAt?: string }

const storage = createMMKV({ id: 'mintseer-update' })
const DISMISSED = 'dismissed-version-code'
const NOTIFIED = 'notified-version-code'
const LAST_CHECK = 'last-background-check'
const BACKGROUND_EVERY_MS = 12 * 60 * 60 * 1000

// The version Android actually installed, read from the APK itself. The bundled app config is only a fallback: it
// once said 13 inside the 1.3.9 APK (versionCode 14), so the app kept offering to update to itself.
const installedCode = Number(Application.nativeBuildVersion)
export const CURRENT_VERSION = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '0.0.0'
export const CURRENT_VERSION_CODE =
  Number.isFinite(installedCode) && installedCode > 0 ? installedCode : Number(Constants.expoConfig?.android?.versionCode ?? 0)

// Updates only ever come from the project's own GitHub releases. Whatever the server says, the button cannot point
// anywhere else, so a tampered server cannot hand out a fake APK.
export const RELEASES_URL = 'https://github.com/kunfahrizalmuha/mintseer/releases'

// Only these shapes pass: /releases, /releases/latest, /releases/tag/<tag>, /releases/latest/download/<file> and
// /releases/download/<tag>/<file>. Dot segments are refused, so a path cannot climb out to another repository.
const RELEASE_PATH = /^https:\/\/github\.com\/kunfahrizalmuha\/mintseer\/releases(\/latest|\/tag\/[\w.-]+|\/latest\/download\/[\w.-]+|\/download\/[\w.-]+\/[\w.-]+)?\/?$/

function safeReleaseUrl(url: unknown): string {
  return typeof url === 'string' && !url.includes('..') && RELEASE_PATH.test(url) ? url : `${RELEASES_URL}/latest`
}

export async function fetchLatestRelease(): Promise<AppRelease | null> {
  const latest = await apiGet<AppRelease>('/v1/app/latest', {}, { timeoutMs: 8000 })
  if (!latest || typeof latest.versionCode !== 'number') return null
  const notes = Array.isArray(latest.notes) ? latest.notes.filter((n) => typeof n === 'string').slice(0, 8) : []
  return { ...latest, notes, url: safeReleaseUrl(latest.url) }
}

// Newer by version code, and never the version name already installed.
export function isNewer(release: AppRelease | null | undefined): release is AppRelease {
  return Boolean(release && release.versionCode > CURRENT_VERSION_CODE && release.version !== CURRENT_VERSION)
}

// ---------- Dismissing the card for one version ----------

const listeners = new Set<() => void>()
let dismissed = storage.getNumber(DISMISSED) ?? 0

export function dismissRelease(versionCode: number) {
  dismissed = versionCode
  storage.set(DISMISSED, versionCode)
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useLatestRelease() {
  return useQuery({
    queryFn: fetchLatestRelease,
    queryKey: ['app-latest'],
    retry: 0,
    staleTime: 6 * 60 * 60 * 1000,
  })
}

// The release to show on the home card: newer than this build and not dismissed by the user.
export function useUpdateNotice(): AppRelease | null {
  const latest = useLatestRelease()
  const hidden = useSyncExternalStore(subscribe, () => dismissed)
  const release = latest.data
  return isNewer(release) && release.versionCode > hidden ? release : null
}

// ---------- Background check: one notification per new version ----------

export async function checkForUpdateInBackground(
  notify: (release: AppRelease) => Promise<void>,
): Promise<void> {
  const now = Date.now()
  if (now - (storage.getNumber(LAST_CHECK) ?? 0) < BACKGROUND_EVERY_MS) return
  storage.set(LAST_CHECK, now)
  const release = await fetchLatestRelease().catch(() => null)
  if (!isNewer(release)) return
  if ((storage.getNumber(NOTIFIED) ?? 0) >= release.versionCode) return
  storage.set(NOTIFIED, release.versionCode)
  await notify(release)
}
