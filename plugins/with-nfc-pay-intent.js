// Tap to pay with NFC: a shop's NFC sticker holds a Solana Pay link (solana:...). Android hands a tapped tag to the
// app whose activity filters android.nfc.action.NDEF_DISCOVERED for that scheme. Expo's `intentFilters` setting
// always prefixes actions with android.intent.action., so this exact NFC action is added here instead.
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins')

const NDEF = 'android.nfc.action.NDEF_DISCOVERED'

module.exports = function withNfcPayIntent(config) {
  return withAndroidManifest(config, (cfg) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults)
    const filters = activity['intent-filter'] ?? []
    const present = filters.some((f) => (f.action ?? []).some((a) => a.$['android:name'] === NDEF))
    if (!present) {
      filters.push({
        action: [{ $: { 'android:name': NDEF } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        data: [{ $: { 'android:scheme': 'solana' } }],
      })
    }
    activity['intent-filter'] = filters
    return cfg
  })
}
