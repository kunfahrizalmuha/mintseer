import { Alert, Linking } from 'react-native'

// Android stops showing a permission prompt once it was denied, and sometimes after it was only dismissed with
// Back; a request then answers at once without showing anything. Buttons that ask for a permission must still
// do something, so every press asks again, and when no prompt appeared the user is offered the app's settings
// page, where the permission can be switched on.

type PermissionResult = { granted: boolean }

// A real prompt stays on screen for at least this long; a silent refusal comes back almost at once.
const PROMPT_SHOWN_MS = 450

export async function askPermission({
  request,
  settingsBody,
  settingsTitle,
}: {
  request: () => Promise<PermissionResult>
  settingsTitle: string
  settingsBody: string
}): Promise<boolean> {
  const started = Date.now()
  const result = await request().catch(() => ({ granted: false }))
  if (result.granted) return true
  // The prompt was shown and the user said no: pressing the button again shows it again.
  if (Date.now() - started >= PROMPT_SHOWN_MS) return false
  Alert.alert(settingsTitle, settingsBody, [
    { style: 'cancel', text: 'Not now' },
    { onPress: () => void Linking.openSettings().catch(() => undefined), text: 'Open settings' },
  ])
  return false
}
