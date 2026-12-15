import { requestWidgetUpdate, type WidgetTaskHandlerProps } from 'react-native-android-widget'

import { refreshTraders } from '@/features/copy/data-access/refresh-traders'
import {
  activeWallet,
  balancesHidden,
  getPortfolioSnapshot,
  isPortfolioWidgetPlaced,
  refreshPortfolioSnapshot,
  setPortfolioWidgetPlaced,
} from '@/features/portfolio/data-access/portfolio-snapshot'
import { getTraders } from '@/features/copy/data-access/traders-store'
import { refreshWatchlist } from '@/features/watch/data-access/refresh-watchlist'
import { getWatchlist } from '@/features/watch/data-access/watchlist-store'

import {
  renderCopyFeed,
  renderMovers,
  renderPortfolio,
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
export const PORTFOLIO_WIDGET = 'Portfolio'

type Items = ReturnType<typeof getWatchlist>

// Every home-screen widget design, in the order the in-app picker shows them. The names match app.json.
export const WIDGETS: { name: string; title: string; size: string; about: string; render: (items: Items, h: number, w: number) => ReturnType<typeof renderTokenSquare> }[] = [
  { about: 'Every token you watch, with price, 24h move and risk.', name: WATCHLIST_WIDGET, render: renderWatchlistWidget, size: '4 x 2', title: 'Watchlist' },
  {
    about: 'What your wallet is worth, how much it moved today, your profit and your biggest holdings.',
    name: PORTFOLIO_WIDGET,
    render: (_items, h) => renderPortfolio(getPortfolioSnapshot(), activeWallet() !== null, balancesHidden(), h),
    size: '4 x 2',
    title: 'Portfolio',
  },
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
  const portfolio = widgetInfo.widgetName === PORTFOLIO_WIDGET
  if (widgetAction === 'WIDGET_DELETED') {
    if (portfolio) setPortfolioWidgetPlaced(false)
    return
  }
  if (widgetAction === 'WIDGET_CLICK') return
  renderWidget(render(widgetInfo.widgetName, getWatchlist(), widgetInfo.height, widgetInfo.width))
  // The Portfolio widget reads the wallet when it is placed and on every periodic update.
  if (portfolio) {
    setPortfolioWidgetPlaced(true)
    if (widgetAction === 'WIDGET_ADDED' || widgetAction === 'WIDGET_UPDATE') {
      try {
        await refreshPortfolioSnapshot()
      } catch {
        // Keep showing the last known values.
      }
      renderWidget(render(widgetInfo.widgetName, getWatchlist(), widgetInfo.height, widgetInfo.width))
    }
    return
  }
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

// Called by the Wallet tab after it reads the wallet, and when balances are hidden or shown.
export async function updatePortfolioWidget() {
  if (!isPortfolioWidgetPlaced()) return
  await requestWidgetUpdate({
    renderWidget: (info) => render(PORTFOLIO_WIDGET, getWatchlist(), info.height, info.width),
    widgetName: PORTFOLIO_WIDGET,
  }).catch((error) => console.warn('[widget] update failed', PORTFOLIO_WIDGET, String(error)))
}
