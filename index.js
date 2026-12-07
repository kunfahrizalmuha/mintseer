// index.js
import './polyfill'

// Loads saved settings (display currency) before background tasks or widgets format any amount.
import './src/features/settings/data-access/app-store'

import { registerWidgetTaskHandler } from 'react-native-android-widget'

// Defines the background watch check before anything renders, so it can run with the app closed.
import './src/features/watch/data-access/background-check'
import { widgetTaskHandler } from './src/features/watch/widget/widget-task-handler'

import 'expo-router/entry'

registerWidgetTaskHandler(widgetTaskHandler)
