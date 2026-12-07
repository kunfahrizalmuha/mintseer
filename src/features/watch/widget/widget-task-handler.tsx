import { requestWidgetUpdate, type WidgetTaskHandlerProps } from 'react-native-android-widget'

import { refreshWatchlist } from '@/features/watch/data-access/refresh-watchlist'
import { getWatchlist } from '@/features/watch/data-access/watchlist-store'

import { renderTokenSquare, renderWatchlistWidget } from './watchlist-widget'

export const WATCHLIST_WIDGET = 'Watchlist'
export const SQUARE_WIDGET = 'TokenSquare'

function render(name: string, items: ReturnType<typeof getWatchlist>, heightDp: number) {
  return name === SQUARE_WIDGET ? renderTokenSquare(items) : renderWatchlistWidget(items, heightDp)
}

// Runs when Android adds, resizes or periodically updates the widget (about every 30 minutes).
export async function widgetTaskHandler({ renderWidget, widgetAction, widgetInfo }: WidgetTaskHandlerProps) {
  if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return
  renderWidget(render(widgetInfo.widgetName, getWatchlist(), widgetInfo.height))
  if (widgetAction === 'WIDGET_UPDATE') {
    try {
      const { items } = await refreshWatchlist({ notify: true })
      renderWidget(render(widgetInfo.widgetName, items, widgetInfo.height))
    } catch {
      // Keep showing the last known values.
    }
  }
}

// Called by the app after any watchlist change or refresh.
export async function updateWatchlistWidget() {
  for (const widgetName of [WATCHLIST_WIDGET, SQUARE_WIDGET]) {
    await requestWidgetUpdate({
      renderWidget: (info) => render(widgetName, getWatchlist(), info.height),
      widgetName,
    }).catch((error) => console.warn('[widget] update failed', widgetName, String(error)))
  }
}
