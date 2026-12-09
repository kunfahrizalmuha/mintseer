import { requestWidgetUpdate, type WidgetTaskHandlerProps } from 'react-native-android-widget'

import { refreshTraders } from '@/features/copy/data-access/refresh-traders'
import { getTraders } from '@/features/copy/data-access/traders-store'
import { refreshWatchlist } from '@/features/watch/data-access/refresh-watchlist'
import { getWatchlist } from '@/features/watch/data-access/watchlist-store'

import {
  renderCopyFeed,
  renderMovers,
  renderRiskBoard,
  renderTicker,
  renderTokenChart,
  renderTokenGrid,
  renderTokenSquare,
  renderTokenStrip,
  renderWatchlistWidget,
} from './watchlist-widget'

export const WATCHLIST_WIDGET = 'Watchlist'
export const SQUARE_WIDGET = 'TokenSquare'

type Items = ReturnType<typeof getWatchlist>

// Every home-screen widget design, in the order the in-app picker shows them. The names match app.json.
export const WIDGETS: { name: string; title: string; size: string; about: string; render: (items: Items, h: number, w: number) => ReturnType<typeof renderTokenSquare> }[] = [
  { about: 'Every token you watch, with price, 24h move and risk.', name: WATCHLIST_WIDGET, render: renderWatchlistWidget, size: '4 x 2', title: 'Watchlist' },
  { about: 'Your main token, large.', name: SQUARE_WIDGET, render: renderTokenSquare, size: '2 x 2', title: 'One token' },
  { about: 'Your main token with a large 24 hour chart, market cap and pool money.', name: 'TokenChart', render: renderTokenChart, size: '4 x 2', title: 'Token chart' },
  { about: 'The latest trades of the traders you follow.', name: 'CopyFeed', render: (_items, h) => renderCopyFeed(getTraders(), h), size: '4 x 2', title: 'Traders you follow' },
  { about: 'Your main token on one slim line.', name: 'TokenStrip', render: renderTokenStrip, size: '4 x 1', title: 'Token strip' },
  { about: 'The biggest riser and faller of the day.', name: 'Movers', render: renderMovers, size: '4 x 2', title: 'Biggest movers' },
  { about: 'Four tokens as tiles.', name: 'TokenGrid', render: renderTokenGrid, size: '4 x 2', title: 'Token grid' },
  { about: 'How many of your tokens are low, moderate or high risk.', name: 'RiskBoard', render: renderRiskBoard, size: '2 x 2', title: 'Risk check' },
  { about: 'Up to four symbols with their 24h change.', name: 'Ticker', render: renderTicker, size: '4 x 1', title: 'Ticker' },
]

function render(name: string, items: Items, heightDp: number, widthDp: number) {
  return (WIDGETS.find((w) => w.name === name) ?? WIDGETS[0]).render(items, heightDp, widthDp)
}

// Runs when Android adds, resizes or periodically updates the widget (about every 30 minutes).
export async function widgetTaskHandler({ renderWidget, widgetAction, widgetInfo }: WidgetTaskHandlerProps) {
  if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return
  renderWidget(render(widgetInfo.widgetName, getWatchlist(), widgetInfo.height, widgetInfo.width))
  if (widgetAction === 'WIDGET_UPDATE') {
    try {
      if (widgetInfo.widgetName === 'CopyFeed') await refreshTraders({ notify: true })
      const { items } = await refreshWatchlist({ notify: true })
      renderWidget(render(widgetInfo.widgetName, items, widgetInfo.height, widgetInfo.width))
    } catch {
      // Keep showing the last known values.
    }
  }
}

// Called by the app after any watchlist change or refresh.
export async function updateWatchlistWidget() {
  for (const { name } of WIDGETS) {
    await requestWidgetUpdate({
      renderWidget: (info) => render(name, getWatchlist(), info.height, info.width),
      widgetName: name,
    }).catch((error) => console.warn('[widget] update failed', name, String(error)))
  }
}
