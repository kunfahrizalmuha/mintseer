// Signs release builds with your own upload key instead of the debug key. The key's location and passwords are
// read from Gradle properties (for example ~/.gradle/gradle.properties), never from this repository:
//   MINTSEER_UPLOAD_STORE_FILE, MINTSEER_UPLOAD_STORE_PASSWORD, MINTSEER_UPLOAD_KEY_ALIAS, MINTSEER_UPLOAD_KEY_PASSWORD
// Without them, release builds fall back to the debug key so the project still builds anywhere.
const { withAppBuildGradle } = require('expo/config-plugins')

const RELEASE_CONFIG = `        release {
            if (project.hasProperty('MINTSEER_UPLOAD_STORE_FILE')) {
                storeFile file(MINTSEER_UPLOAD_STORE_FILE)
                storePassword MINTSEER_UPLOAD_STORE_PASSWORD
                keyAlias MINTSEER_UPLOAD_KEY_ALIAS
                keyPassword MINTSEER_UPLOAD_KEY_PASSWORD
            }
        }
`

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    let gradle = mod.modResults.contents
    if (!gradle.includes('MINTSEER_UPLOAD_STORE_FILE')) {
      // Only the release build type changes; the debug build type keeps the debug key.
      gradle = gradle.replace(
        /(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/,
        "$1signingConfig project.hasProperty('MINTSEER_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
      )
      gradle = gradle.replace(
        /signingConfigs \{\n(\s+)debug \{/,
        (match, indent) => `signingConfigs {\n${RELEASE_CONFIG}${indent}debug {`,
      )
    }
    mod.modResults.contents = gradle
    return mod
  })
}
