// Windows builds can fail with "ninja: error: mkdir(...): No such file or directory" because the CMake 3.22
// that the Android Gradle plugin picks by default ships a ninja without long path support. When
// ANDROID_CMAKE_DIR points at a newer SDK CMake (for example .../Android/Sdk/cmake/3.31.6), this plugin writes
// it to android/local.properties on every prebuild. Without the variable it does nothing.
const fs = require('fs')
const path = require('path')
const { withDangerousMod } = require('expo/config-plugins')

module.exports = function withAndroidCmakeDir(config) {
  return withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const cmakeDir = process.env.ANDROID_CMAKE_DIR
      if (!cmakeDir) return modConfig
      const file = path.join(modConfig.modRequest.platformProjectRoot, 'local.properties')
      const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
      const kept = existing.split(/\r?\n/).filter((line) => line && !line.startsWith('cmake.dir='))
      const escaped = cmakeDir.replace(/\\/g, '/').replace(/^([A-Za-z]):/, '$1\\:')
      fs.writeFileSync(file, [...kept, `cmake.dir=${escaped}`, ''].join('\n'))
      return modConfig
    },
  ])
}
