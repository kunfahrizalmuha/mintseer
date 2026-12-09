'use no memo'
// Widget trees are plain render functions; the React Compiler must not transform them.

import { FlexWidget, SvgWidget, TextWidget } from 'react-native-android-widget'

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

// ---------- More designs ----------

const MARK =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="160 290 704 440"><g transform="translate(0 -46)"><path d="M206 548 C 312 330, 712 330, 818 548" fill="none" stroke="INK" stroke-width="62" stroke-linecap="round"/><circle cx="512" cy="600" r="132" fill="none" stroke="#3D8BFF" stroke-width="58" stroke-dasharray="48 21.1" transform="rotate(-90 512 600)"/><circle cx="512" cy="600" r="50" fill="INK"/></g></svg>'

function mark(p: Palette, size = 18) {
  return <SvgWidget style={{ height: Math.round(size * 0.625), width: size }} svg={MARK.replace(/INK/g, p.ink)} />
}

function changeColor(change: number | null, p: Palette) {
  return change === null || change === 0 ? p.muted : change > 0 ? p.up : p.down
}

function shell(p: Palette, uri: string, children: React.ReactNode, padding = 12) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri }}
      style={{
        backgroundColor: p.bg,
        borderRadius: 20,
        flexDirection: 'column',
        height: 'match_parent',
        justifyContent: 'space-between',
        padding,
        width: 'match_parent',
      }}
    >
      {children}
    </FlexWidget>
  )
}

function emptyShell(p: Palette, text: string) {
  return shell(
    p,
    'mintseer://',
    <FlexWidget style={{ flexDirection: 'column' }}>
      <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', flexGap: 6 }}>
        {mark(p)}
        <TextWidget style={{ color: p.ink, fontSize: 14, fontWeight: '700' }} text="Mintseer" />
      </FlexWidget>
      <TextWidget style={{ color: p.muted, fontSize: 12, marginTop: 6 }} text={text} />
    </FlexWidget>,
  )
}

// 4x1 strip: the main token on one line.
function buildStrip(item: WatchItem | undefined, p: Palette) {
  if (!item) return emptyShell(p, 'Watch a token to see it here.')
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: `mintseer://token/${item.mint}` }}
      style={{
        alignItems: 'center',
        backgroundColor: p.bg,
        borderRadius: 20,
        flexDirection: 'row',
        height: 'match_parent',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        width: 'match_parent',
      }}
    >
      <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', flexGap: 8 }}>
        {mark(p, 22)}
        <FlexWidget style={{ flexDirection: 'column' }}>
          <TextWidget maxLines={1} style={{ color: p.ink, fontSize: 16, fontWeight: '700' }} text={item.symbol} truncate="END" />
          <TextWidget style={{ color: levelColor(item.level, p), fontSize: 11, fontWeight: '600' }} text={`${item.level} risk`} />
        </FlexWidget>
      </FlexWidget>
      <FlexWidget style={{ alignItems: 'flex-end', flexDirection: 'column' }}>
        <TextWidget style={{ color: p.ink, fontSize: 18, fontWeight: '700' }} text={formatPrice(item.last.priceUsd)} />
        <TextWidget
          style={{ color: changeColor(item.last.change24h, p), fontSize: 12, fontWeight: '600' }}
          text={`${formatSignedPercent(item.last.change24h)} 24h`}
        />
      </FlexWidget>
    </FlexWidget>
  )
}

export function renderTokenStrip(items: WatchItem[]) {
  return { dark: buildStrip(items[0], DARK), light: buildStrip(items[0], LIGHT) }
}

function tile(item: WatchItem, p: Palette, label?: string) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: `mintseer://token/${item.mint}` }}
      key={item.mint}
      style={{
        backgroundColor: p.line,
        borderRadius: 14,
        flex: 1,
        flexDirection: 'column',
        height: 'match_parent',
        justifyContent: 'space-between',
        padding: 10,
      }}
    >
      {label ? <TextWidget style={{ color: p.muted, fontSize: 10, fontWeight: '600' }} text={label} /> : null}
      <TextWidget maxLines={1} style={{ color: p.ink, fontSize: 14, fontWeight: '700' }} text={item.symbol} truncate="END" />
      <TextWidget style={{ color: p.ink, fontSize: 13 }} text={formatPrice(item.last.priceUsd)} />
      <TextWidget
        style={{ color: changeColor(item.last.change24h, p), fontSize: 12, fontWeight: '700' }}
        text={formatSignedPercent(item.last.change24h)}
      />
    </FlexWidget>
  )
}

// Fills an empty slot, so a short watchlist still makes a full widget.
function hintTile(p: Palette, text: string, key: string) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: 'mintseer://' }}
      key={key}
      style={{
        alignItems: 'center',
        borderColor: p.line,
        borderRadius: 14,
        borderWidth: 1,
        flex: 1,
        flexDirection: 'column',
        height: 'match_parent',
        justifyContent: 'center',
        padding: 10,
      }}
    >
      <TextWidget style={{ color: p.muted, fontSize: 12, textAlign: 'center' }} text={text} />
    </FlexWidget>
  )
}

function header(p: Palette, title: string) {
  return (
    <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', flexGap: 6, paddingBottom: 8 }}>
      {mark(p)}
      <TextWidget style={{ color: p.ink, fontSize: 13, fontWeight: '700' }} text={title} />
    </FlexWidget>
  )
}

// 4x2: the biggest riser and the biggest faller of the last 24 hours.
function buildMovers(items: WatchItem[], p: Palette) {
  const moving = items.filter((i) => i.last.change24h !== null)
  if (!moving.length) return emptyShell(p, 'Watch two or more tokens to see the biggest movers.')
  const sorted = [...moving].sort((a, b) => (b.last.change24h ?? 0) - (a.last.change24h ?? 0))
  const up = sorted[0]
  const down = sorted[sorted.length - 1]
  return shell(
    p,
    'mintseer://watch',
    <FlexWidget style={{ flexDirection: 'column', height: 'match_parent', width: 'match_parent' }}>
      {header(p, 'Biggest movers, 24h')}
      <FlexWidget style={{ flex: 1, flexDirection: 'row', flexGap: 8, width: 'match_parent' }}>
        {tile(up, p, 'TOP RISER')}
        {down.mint !== up.mint ? tile(down, p, 'TOP FALLER') : hintTile(p, 'Watch one more token to compare', 'hint')}
      </FlexWidget>
    </FlexWidget>,
  )
}

export function renderMovers(items: WatchItem[]) {
  return { dark: buildMovers(items, DARK), light: buildMovers(items, LIGHT) }
}

// 4x2: four tokens as tiles.
function buildGrid(items: WatchItem[], p: Palette) {
  if (!items.length) return emptyShell(p, 'Watch tokens to fill this grid.')
  const cells = [0, 1, 2, 3].map((i) => (items[i] ? tile(items[i], p) : hintTile(p, '+ Watch a token', `hint${i}`)))
  return shell(
    p,
    'mintseer://watch',
    <FlexWidget style={{ flexDirection: 'column', flexGap: 8, height: 'match_parent', width: 'match_parent' }}>
      <FlexWidget style={{ flex: 1, flexDirection: 'row', flexGap: 8, width: 'match_parent' }}>
        {cells.slice(0, 2)}
      </FlexWidget>
      <FlexWidget style={{ flex: 1, flexDirection: 'row', flexGap: 8, width: 'match_parent' }}>
        {cells.slice(2, 4)}
      </FlexWidget>
    </FlexWidget>,
    10,
  )
}

export function renderTokenGrid(items: WatchItem[]) {
  return { dark: buildGrid(items, DARK), light: buildGrid(items, LIGHT) }
}

// 2x2: how many watched tokens sit at each risk level.
function buildRisk(items: WatchItem[], p: Palette) {
  if (!items.length) return emptyShell(p, 'Watch tokens to see their risk here.')
  const low = items.filter((i) => i.level === 'Low').length
  const mid = items.filter((i) => i.level === 'Moderate').length
  const high = items.length - low - mid
  const row = (label: string, count: number, color: `#${string}`) => (
    <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}>
      <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', flexGap: 6 }}>
        <FlexWidget style={{ backgroundColor: color, borderRadius: 4, height: 8, width: 8 }} />
        <TextWidget style={{ color: p.ink, fontSize: 13 }} text={label} />
      </FlexWidget>
      <TextWidget style={{ color: p.ink, fontSize: 15, fontWeight: '700' }} text={String(count)} />
    </FlexWidget>
  )
  return shell(
    p,
    'mintseer://watch',
    <FlexWidget style={{ flexDirection: 'column', height: 'match_parent', justifyContent: 'space-between', width: 'match_parent' }}>
      {header(p, 'Risk check')}
      {row('Low', low, p.up)}
      {row('Moderate', mid, p.warn)}
      {row('High', high, p.down)}
      <TextWidget style={{ color: p.muted, fontSize: 10 }} text={`${items.length} watched`} />
    </FlexWidget>,
  )
}

export function renderRiskBoard(items: WatchItem[]) {
  return { dark: buildRisk(items, DARK), light: buildRisk(items, LIGHT) }
}

// 4x1: up to four symbols with their 24 hour change.
function buildTicker(items: WatchItem[], p: Palette) {
  if (!items.length) return emptyShell(p, 'Watch tokens to see them here.')
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: 'mintseer://watch' }}
      style={{
        alignItems: 'center',
        backgroundColor: p.bg,
        borderRadius: 20,
        flexDirection: 'row',
        flexGap: 6,
        height: 'match_parent',
        paddingHorizontal: 10,
        width: 'match_parent',
      }}
    >
      {items.slice(0, 4).map((item) => (
        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{ uri: `mintseer://token/${item.mint}` }}
          key={item.mint}
          style={{ alignItems: 'center', flex: 1, flexDirection: 'column' }}
        >
          <TextWidget maxLines={1} style={{ color: p.ink, fontSize: 13, fontWeight: '700' }} text={item.symbol} truncate="END" />
          <TextWidget
            style={{ color: changeColor(item.last.change24h, p), fontSize: 12, fontWeight: '700' }}
            text={formatSignedPercent(item.last.change24h)}
          />
        </FlexWidget>
      ))}
    </FlexWidget>
  )
}

export function renderTicker(items: WatchItem[]) {
  return { dark: buildTicker(items, DARK), light: buildTicker(items, LIGHT) }
}
