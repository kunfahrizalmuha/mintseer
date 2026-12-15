import * as BackgroundTask from 'expo-background-task'
import * as TaskManager from 'expo-task-manager'

import { refreshTraders } from '@/features/copy/data-access/refresh-traders'
import { getTraders } from '@/features/copy/data-access/traders-store'
import { isPortfolioWidgetPlaced, refreshPortfolioSnapshot } from '@/features/portfolio/data-access/portfolio-snapshot'
import { checkForUpdateInBackground } from '@/features/update/app-update'
import { updateWatchlistWidget } from '@/features/watch/widget/widget-task-handler'

import { sendUpdateNotice } from './alerts'
import { getWatchlist } from './watchlist-store'

import { refreshWatchlist } from './refresh-watchlist'

export const WATCH_TASK = 'mintseer-watch-check'

// Must be defined at module load, before the app renders, so Android can wake it with the app closed.
TaskManager.defineTask(WATCH_TASK, async () => {
  try {
    if (getWatchlist().length) await refreshWatchlist({ notify: true })
    // Traders the user follows: new trades become alerts.
    if (getTraders().length) await refreshTraders({ notify: true })
    // A Portfolio widget on the home screen: read the wallet again for it.
    const portfolio = isPortfolioWidgetPlaced()
    if (portfolio) await refreshPortfolioSnapshot().catch(() => null)
    if (getWatchlist().length || getTraders().length || portfolio) await updateWatchlistWidget()
    // At most twice a day: is there a newer Mintseer? One notification per new version.
    await checkForUpdateInBackground((release) => sendUpdateNotice(release))
    return BackgroundTask.BackgroundTaskResult.Success
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed
  }
})

// Android runs it about every 15 minutes at best; the OS decides the exact time to save battery.
export async function registerWatchCheck() {
  const status = await BackgroundTask.getStatusAsync()
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return false
  if (!(await TaskManager.isTaskRegisteredAsync(WATCH_TASK))) {
    await BackgroundTask.registerTaskAsync(WATCH_TASK, { minimumInterval: 15 })
  }
  return true
}
