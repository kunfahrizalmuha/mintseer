import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'

import { askPermission } from '@/features/shell/data-access/permissions'

const CHANNEL_ID = 'token-alerts'
const CATEGORY_ID = 'token-alert'
const DIGEST_ID = 'daily-digest'

// Alert notifications carry two buttons: open the token's check, or snooze its alerts for an hour.
void Notifications.setNotificationCategoryAsync(CATEGORY_ID, [
  { buttonTitle: 'Open check', identifier: 'open', options: { opensAppToForeground: true } },
  { buttonTitle: 'Snooze 1 hour', identifier: 'snooze', options: { opensAppToForeground: true } },
]).catch(() => undefined)

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
})

async function ensureChannel() {
  if (Platform.OS !== 'android') return
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    // The enum exists at runtime and in the types; the import plugin cannot follow its re-export.
    // eslint-disable-next-line import/namespace
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: '#3D8BFF',
    name: 'Token alerts',
    vibrationPattern: [0, 200, 120, 200],
  })
}

export async function alertsAllowed(): Promise<boolean> {
  const { granted } = await Notifications.getPermissionsAsync()
  return granted
}

// Asks for notifications, first when the user watches a token so the request has an obvious reason. Every call
// asks again (Android may still show the prompt even when it reports it will not). From a button the user pressed
// to turn alerts on (orSettings), a refusal that showed no prompt offers the app's settings page instead.
export async function requestAlertPermission(orSettings = false): Promise<boolean> {
  await ensureChannel()
  const current = await Notifications.getPermissionsAsync()
  if (current.granted) return true
  if (!orSettings) return (await Notifications.requestPermissionsAsync()).granted
  return askPermission({
    request: () => Notifications.requestPermissionsAsync(),
    settingsBody:
      'Android is no longer showing the notification prompt for Mintseer. Open settings, tap Notifications and switch them on.',
    settingsTitle: 'Turn on notifications',
  })
}

export async function sendTokenAlert({ body, mint, title }: { title: string; body: string; mint: string }) {
  await ensureChannel()
  await Notifications.scheduleNotificationAsync({
    content: { body, categoryIdentifier: CATEGORY_ID, data: { mint, url: `mintseer://token/${mint}` }, title },
    trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
  })
}

// A morning summary at 9:00 that opens the watchlist.
export async function setDailyDigest(enabled: boolean) {
  await Notifications.cancelScheduledNotificationAsync(DIGEST_ID).catch(() => undefined)
  if (!enabled) return
  await ensureChannel()
  await Notifications.scheduleNotificationAsync({
    content: {
      body: 'See how the tokens you watch moved overnight.',
      data: { url: 'mintseer://watch' },
      title: 'Morning check',
    },
    identifier: DIGEST_ID,
    trigger: { channelId: CHANNEL_ID, hour: 9, minute: 0, type: Notifications.SchedulableTriggerInputTypes.DAILY },
  })
}

// Tells the user a new Mintseer version is out. Opens the app's home, where the update card waits.
export async function sendUpdateNotice({ notes, version }: { version: string; notes: string[] }) {
  await ensureChannel()
  await Notifications.scheduleNotificationAsync({
    content: {
      body: notes[0] ? `What's new: ${notes[0]}` : 'Open Mintseer to see what changed.',
      data: { url: 'mintseer://update' },
      title: `Mintseer ${version} is available`,
    },
    trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
  })
}
