'use no memo'
// Widget trees are plain render functions; the React Compiler must not transform them.

import { FlexWidget, TextWidget } from 'react-native-android-widget'

import { formatPrice, formatSignedPercent } from '@/features/scan/util/format'
import type { WatchItem } from '@/features/watch/data-access/watchlist-store'

// Home-screen widget. Colors follow DESIGN.md; the widget picks the light or dark tree with the system theme.
type Palette = {
  bg: `#${string}`
  ink: `#${string}`
  muted: `#${string}`
  line: `#${string}`
  up: `#${string}`
  down: `#${string}`
  warn: `#${string}`
}

const LIGHT: Palette = {
  bg: '#FFFFFF',
  down: '#B91C1C',
  ink: '#171717',
  line: '#E5E5E5',
  muted: '#525252',
  up: '#047857',
  warn: '#B45309',
}
const DARK: Palette = {
  bg: '#15171C',
  down: '#F87171',
  ink: '#F4F5F7',
  line: '#2A2E36',
  muted: '#9BA1AC',
  up: '#34D399',
  warn: '#FBBF24',
}

function levelColor(level: WatchItem['level'], p: Palette) {
  if (level === 'Low') return p.up
  if (level === 'Moderate') return p.warn
  return p.down
}

// Plain builder functions, not components: the widget library renders the returned tree directly,
// and the React Compiler would add hooks to anything that looks like a component.
function buildRow(item: WatchItem, p: Palette) {
  const change = item.last.change24h
  const changeColor = change === null || change === 0 ? p.muted : change > 0 ? p.up : p.down
  return (
    <FlexWidget
      key={item.mint}
      clickAction="OPEN_URI"
      clickActionData={{ uri: `mintseer://token/${item.mint}` }}
      style={{
        alignItems: 'center',
        borderTopColor: p.line,
        borderTopWidth: 1,
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: 8,
        width: 'match_parent',
      }}
    >
      <FlexWidget style={{ flexDirection: 'column' }}>
        <TextWidget
          maxLines={1}
          style={{ color: p.ink, fontSize: 15, fontWeight: '600' }}
          text={item.symbol}
          truncate="END"
        />
        <TextWidget style={{ color: levelColor(item.level, p), fontSize: 12 }} text={`${item.level} risk`} />
      </FlexWidget>
      <FlexWidget style={{ alignItems: 'flex-end', flexDirection: 'column' }}>
        <TextWidget style={{ color: p.ink, fontSize: 15, fontWeight: '500' }} text={formatPrice(item.last.priceUsd)} />
        <TextWidget style={{ color: changeColor, fontSize: 12 }} text={`${formatSignedPercent(change)} 24h`} />
      </FlexWidget>
    </FlexWidget>
  )
}

function buildTree(items: WatchItem[], maxRows: number, p: Palette) {
  const updated = items.reduce((latest, item) => Math.max(latest, item.last.updatedAt), 0)
  const time = updated ? new Date(updated).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : null
  return (
    <FlexWidget
      style={{
        backgroundColor: p.bg,
        borderRadius: 16,
        flexDirection: 'column',
        height: 'match_parent',
        padding: 14,
        width: 'match_parent',
      }}
    >
      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={{ uri: 'mintseer://watch' }}
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          paddingBottom: 6,
          width: 'match_parent',
        }}
      >
        <TextWidget style={{ color: p.ink, fontSize: 14, fontWeight: '700' }} text="Mintseer watchlist" />
        <TextWidget style={{ color: p.muted, fontSize: 11 }} text={time ? `Updated ${time}` : ''} />
      </FlexWidget>
      {items.length ? (
        items.slice(0, maxRows).map((item) => buildRow(item, p))
      ) : (
        <FlexWidget clickAction="OPEN_APP" style={{ flexDirection: 'column', paddingTop: 8, width: 'match_parent' }}>
          <TextWidget
            style={{ color: p.muted, fontSize: 13 }}
            text="Check a token in Mintseer and tap Watch to see it here."
          />
        </FlexWidget>
      )}
      <FlexWidget style={{ flexDirection: 'row', paddingTop: 6, width: 'match_parent' }}>
        <TextWidget style={{ color: p.muted, fontSize: 10 }} text="Data provided by CoinGecko" />
      </FlexWidget>
    </FlexWidget>
  )
}

export function renderWatchlistWidget(items: WatchItem[], heightDp: number) {
  const maxRows = Math.max(1, Math.min(6, Math.floor((heightDp - 60) / 48)))
  return {
    dark: buildTree(items, maxRows, DARK),
    light: buildTree(items, maxRows, LIGHT),
  }
}

// Square 2x2 widget: the first watched token, large.
function buildSquare(item: WatchItem | undefined, p: Palette) {
  if (!item) {
    return (
      <FlexWidget
        clickAction="OPEN_APP"
        style={{
          backgroundColor: p.bg,
          borderRadius: 16,
          flexDirection: 'column',
          height: 'match_parent',
          justifyContent: 'center',
          padding: 12,
          width: 'match_parent',
        }}
      >
        <TextWidget style={{ color: p.ink, fontSize: 14, fontWeight: '700' }} text="Mintseer" />
        <TextWidget style={{ color: p.muted, fontSize: 12 }} text="Watch a token to see it here." />
      </FlexWidget>
    )
  }
  const change = item.last.change24h
  const changeColor = change === null || change === 0 ? p.muted : change > 0 ? p.up : p.down
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: `mintseer://token/${item.mint}` }}
      style={{
        backgroundColor: p.bg,
        borderRadius: 16,
        flexDirection: 'column',
        height: 'match_parent',
        justifyContent: 'space-between',
        padding: 12,
        width: 'match_parent',
      }}
    >
      <TextWidget
        maxLines={1}
        style={{ color: p.ink, fontSize: 16, fontWeight: '700' }}
        text={item.symbol}
        truncate="END"
      />
      <FlexWidget style={{ flexDirection: 'column' }}>
        <TextWidget style={{ color: p.ink, fontSize: 20, fontWeight: '600' }} text={formatPrice(item.last.priceUsd)} />
        <TextWidget
          style={{ color: changeColor, fontSize: 13, fontWeight: '500' }}
          text={`${formatSignedPercent(change)} 24h`}
        />
      </FlexWidget>
      <TextWidget
        style={{ color: levelColor(item.level, p), fontSize: 12, fontWeight: '600' }}
        text={`${item.level} risk`}
      />
    </FlexWidget>
  )
}

export function renderTokenSquare(items: WatchItem[]) {
  return { dark: buildSquare(items[0], DARK), light: buildSquare(items[0], LIGHT) }
}
