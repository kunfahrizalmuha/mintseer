'use no memo'
// Widget trees are plain render functions; the React Compiler must not transform them.

import { FlexWidget, ImageWidget, SvgWidget, TextWidget } from 'react-native-android-widget'

import { formatPrice, formatSignedPercent, formatUsd, getDisplayCurrency, shortAddress } from '@/features/scan/util/format'
import type { TraderItem } from '@/features/copy/data-access/traders-store'
import type { PortfolioSnapshot } from '@/features/portfolio/data-access/portfolio-snapshot'
import type { WatchItem } from '@/features/watch/data-access/watchlist-store'

import { widgetLogo } from './widget-logos'

// Home-screen widgets. Colors follow DESIGN.md; each widget has a light and a dark tree and Android picks one.
// Every token shows its logo, and where there is room a 24 hour sparkline and the market cap.
type Hex = `#${string}`
type Palette = { bg: Hex; tile: Hex; ink: Hex; muted: Hex; line: Hex; up: Hex; down: Hex; warn: Hex; brand: Hex }

const LIGHT: Palette = {
  bg: '#FFFFFF',
  brand: '#2563EB',
  down: '#B91C1C',
  ink: '#0B0C0F',
  line: '#E5E7EB',
  muted: '#5B6270',
  tile: '#F2F3F5',
  up: '#047857',
  warn: '#B45309',
}
const DARK: Palette = {
  bg: '#15171C',
  brand: '#3D8BFF',
  down: '#F87171',
  ink: '#F4F5F7',
  line: '#2A2E36',
  muted: '#9BA1AC',
  tile: '#1E2127',
  up: '#34D399',
  warn: '#FBBF24',
}

const MARK =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="160 290 704 440"><g transform="translate(0 -46)"><path d="M206 548 C 312 330, 712 330, 818 548" fill="none" stroke="INK" stroke-width="62" stroke-linecap="round"/><circle cx="512" cy="600" r="132" fill="none" stroke="#3D8BFF" stroke-width="58" stroke-dasharray="48 21.1" transform="rotate(-90 512 600)"/><circle cx="512" cy="600" r="50" fill="INK"/></g></svg>'

function mark(p: Palette, size = 18) {
  return <SvgWidget style={{ height: Math.round(size * 0.625), width: size }} svg={MARK.replace(/INK/g, p.ink)} />
}

function levelColor(level: WatchItem['level'], p: Palette) {
  if (level === 'Low') return p.up
  if (level === 'Moderate') return p.warn
  return p.down
}

function changeColor(change: number | null, p: Palette) {
  return change === null || change === 0 ? p.muted : change > 0 ? p.up : p.down
}

// The token's own logo, or its first letter on a disc when no logo is stored yet.
function logo(item: { mint: string; symbol: string }, p: Palette, size: number) {
  const image = widgetLogo(item.mint)
  if (image) return <ImageWidget image={image} imageHeight={size} imageWidth={size} radius={size / 2} />
  return (
    <FlexWidget
      style={{ alignItems: 'center', backgroundColor: p.line, borderRadius: size / 2, height: size, justifyContent: 'center', width: size }}
    >
      <TextWidget style={{ color: p.ink, fontSize: Math.round(size * 0.45), fontWeight: '700' }} text={item.symbol.slice(0, 1).toUpperCase()} />
    </FlexWidget>
  )
}

// A 24 hour price line with a soft fill, green when the token ends above where it started. The drawing is made
// four times larger than its box: Android shrinks a widget SVG to fit, but does not enlarge a small one.
const SCALE = 4
function spark(item: WatchItem, p: Palette, width: number, height: number) {
  const points = (item.spark ?? []).filter((n) => Number.isFinite(n))
  if (points.length < 4) return null
  const w = width * SCALE
  const h = height * SCALE
  const min = Math.min(...points)
  const max = Math.max(...points)
  const span = max - min || 1
  const step = w / (points.length - 1)
  const pad = 2 * SCALE
  const xy = points.map((v, i) => `${(i * step).toFixed(1)},${(h - pad - ((v - min) / span) * (h - pad * 2)).toFixed(1)}`)
  const color = points[points.length - 1] >= points[0] ? p.up : p.down
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polygon points="0,${h} ${xy.join(' ')} ${w},${h}" fill="${color}" fill-opacity="0.16"/><polyline points="${xy.join(' ')}" fill="none" stroke="${color}" stroke-width="${2 * SCALE}" stroke-linejoin="round" stroke-linecap="round"/></svg>`
  return <SvgWidget style={{ height, width }} svg={svg} />
}

function cap(item: WatchItem) {
  return item.last.marketCapUsd ? `MC ${formatUsd(item.last.marketCapUsd)}` : ''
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

function header(p: Palette, title: string, right = '') {
  return (
    <FlexWidget
      style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 8, width: 'match_parent' }}
    >
      <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', flexGap: 6 }}>
        {mark(p)}
        <TextWidget style={{ color: p.ink, fontSize: 13, fontWeight: '700' }} text={title} />
      </FlexWidget>
      <TextWidget style={{ color: p.muted, fontSize: 10 }} text={right} />
    </FlexWidget>
  )
}

function emptyShell(p: Palette, text: string, uri = 'mintseer://') {
  return shell(
    p,
    uri,
    <FlexWidget style={{ flexDirection: 'column' }}>
      <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', flexGap: 6 }}>
        {mark(p)}
        <TextWidget style={{ color: p.ink, fontSize: 14, fontWeight: '700' }} text="Mintseer" />
      </FlexWidget>
      <TextWidget style={{ color: p.muted, fontSize: 12, marginTop: 6 }} text={text} />
    </FlexWidget>,
  )
}

function updatedAt(items: WatchItem[]) {
  const updated = items.reduce((latest, item) => Math.max(latest, item.last.updatedAt), 0)
  return updated ? new Date(updated).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : ''
}

// ---------- Watchlist (4x2 and taller): one row per token ----------

function buildRow(item: WatchItem, p: Palette) {
  const change = item.last.change24h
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
        paddingVertical: 7,
        width: 'match_parent',
      }}
    >
      <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', flexGap: 8 }}>
        {logo(item, p, 30)}
        <FlexWidget style={{ flexDirection: 'column' }}>
          <TextWidget maxLines={1} style={{ color: p.ink, fontSize: 14, fontWeight: '700' }} text={item.symbol} truncate="END" />
          <TextWidget
            style={{ color: levelColor(item.level, p), fontSize: 11 }}
            text={`${item.level} risk${cap(item) ? `, ${cap(item)}` : ''}`}
          />
        </FlexWidget>
      </FlexWidget>
      <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', flexGap: 10 }}>
        {spark(item, p, 54, 24)}
        <FlexWidget style={{ alignItems: 'flex-end', flexDirection: 'column' }}>
          <TextWidget style={{ color: p.ink, fontSize: 14, fontWeight: '600' }} text={formatPrice(item.last.priceUsd, { compact: true })} />
          <TextWidget style={{ color: changeColor(change, p), fontSize: 11, fontWeight: '600' }} text={`${formatSignedPercent(change)} 24h`} />
        </FlexWidget>
      </FlexWidget>
    </FlexWidget>
  )
}

function buildList(items: WatchItem[], maxRows: number, p: Palette) {
  if (!items.length) return emptyShell(p, 'Check a token in Mintseer and tap Watch to see it here.')
  return shell(
    p,
    'mintseer://watch',
    <FlexWidget style={{ flexDirection: 'column', height: 'match_parent', width: 'match_parent' }}>
      {header(p, 'Watchlist', updatedAt(items) ? `Updated ${updatedAt(items)}` : '')}
      {items.slice(0, maxRows).map((item) => buildRow(item, p))}
      <TextWidget style={{ color: p.muted, fontSize: 9, marginTop: 4 }} text="Data provided by CoinGecko" />
    </FlexWidget>,
  )
}

export function renderWatchlistWidget(items: WatchItem[], heightDp: number) {
  const maxRows = Math.max(1, Math.min(6, Math.floor((heightDp - 62) / 46)))
  return { dark: buildList(items, maxRows, DARK), light: buildList(items, maxRows, LIGHT) }
}

// ---------- One token (2x2) ----------

function buildSquare(item: WatchItem | undefined, p: Palette) {
  if (!item) return emptyShell(p, 'Watch a token to see it here.')
  const change = item.last.change24h
  return shell(
    p,
    `mintseer://token/${item.mint}`,
    <FlexWidget style={{ flexDirection: 'column', height: 'match_parent', justifyContent: 'space-between', width: 'match_parent' }}>
      <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', flexGap: 8 }}>
        {logo(item, p, 30)}
        <FlexWidget style={{ flexDirection: 'column' }}>
          <TextWidget maxLines={1} style={{ color: p.ink, fontSize: 15, fontWeight: '700' }} text={item.symbol} truncate="END" />
          <TextWidget style={{ color: levelColor(item.level, p), fontSize: 10, fontWeight: '600' }} text={`${item.level} risk`} />
        </FlexWidget>
      </FlexWidget>
      {spark(item, p, 120, 30)}
      <FlexWidget style={{ flexDirection: 'column' }}>
        <TextWidget style={{ color: p.ink, fontSize: 19, fontWeight: '700' }} text={formatPrice(item.last.priceUsd, { compact: true })} />
        <TextWidget
          style={{ color: changeColor(change, p), fontSize: 12, fontWeight: '600' }}
          text={`${formatSignedPercent(change)} 24h`}
        />
        <TextWidget style={{ color: p.muted, fontSize: 10 }} text={cap(item)} />
      </FlexWidget>
    </FlexWidget>,
  )
}

export function renderTokenSquare(items: WatchItem[]) {
  return { dark: buildSquare(items[0], DARK), light: buildSquare(items[0], LIGHT) }
}

// ---------- Token strip (4x1) ----------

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
        paddingHorizontal: 14,
        width: 'match_parent',
      }}
    >
      <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', flexGap: 8 }}>
        {logo(item, p, 34)}
        <FlexWidget style={{ flexDirection: 'column' }}>
          <TextWidget maxLines={1} style={{ color: p.ink, fontSize: 15, fontWeight: '700' }} text={item.symbol} truncate="END" />
          <TextWidget style={{ color: p.muted, fontSize: 10 }} text={cap(item) || `${item.level} risk`} />
        </FlexWidget>
      </FlexWidget>
      {spark(item, p, 70, 28)}
      <FlexWidget style={{ alignItems: 'flex-end', flexDirection: 'column' }}>
        <TextWidget style={{ color: p.ink, fontSize: 17, fontWeight: '700' }} text={formatPrice(item.last.priceUsd, { compact: true })} />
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

// ---------- Tiles, used by movers and the grid ----------

function tile(item: WatchItem, p: Palette, label?: string) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: `mintseer://token/${item.mint}` }}
      key={item.mint}
      style={{
        backgroundColor: p.tile,
        borderRadius: 14,
        flex: 1,
        flexDirection: 'column',
        height: 'match_parent',
        justifyContent: 'space-between',
        padding: 9,
      }}
    >
      <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', flexGap: 6 }}>
        {logo(item, p, 22)}
        <FlexWidget style={{ flexDirection: 'column' }}>
          {label ? <TextWidget style={{ color: p.muted, fontSize: 9, fontWeight: '700' }} text={label} /> : null}
          <TextWidget maxLines={1} style={{ color: p.ink, fontSize: 13, fontWeight: '700' }} text={item.symbol} truncate="END" />
        </FlexWidget>
      </FlexWidget>
      <FlexWidget style={{ alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}>
        <FlexWidget style={{ flexDirection: 'column' }}>
          <TextWidget style={{ color: p.ink, fontSize: 13, fontWeight: '600' }} text={formatPrice(item.last.priceUsd, { compact: true })} />
          <TextWidget
            style={{ color: changeColor(item.last.change24h, p), fontSize: 11, fontWeight: '700' }}
            text={formatSignedPercent(item.last.change24h)}
          />
          <TextWidget style={{ color: p.muted, fontSize: 9 }} text={cap(item)} />
        </FlexWidget>
        {spark(item, p, 46, 22)}
      </FlexWidget>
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
      {header(p, 'Biggest movers, 24h', updatedAt(items))}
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
      <FlexWidget style={{ flex: 1, flexDirection: 'row', flexGap: 8, width: 'match_parent' }}>{cells.slice(0, 2)}</FlexWidget>
      <FlexWidget style={{ flex: 1, flexDirection: 'row', flexGap: 8, width: 'match_parent' }}>{cells.slice(2, 4)}</FlexWidget>
    </FlexWidget>,
    10,
  )
}

export function renderTokenGrid(items: WatchItem[]) {
  return { dark: buildGrid(items, DARK), light: buildGrid(items, LIGHT) }
}

// 2x2: how many watched tokens sit at each risk level, with their logos.
function buildRisk(items: WatchItem[], p: Palette) {
  if (!items.length) return emptyShell(p, 'Watch tokens to see their risk here.')
  const groups: { label: string; color: Hex; list: WatchItem[] }[] = [
    { color: p.up, label: 'Low', list: items.filter((i) => i.level === 'Low') },
    { color: p.warn, label: 'Moderate', list: items.filter((i) => i.level === 'Moderate') },
    { color: p.down, label: 'High', list: items.filter((i) => i.level !== 'Low' && i.level !== 'Moderate') },
  ]
  return shell(
    p,
    'mintseer://watch',
    <FlexWidget style={{ flexDirection: 'column', height: 'match_parent', justifyContent: 'space-between', width: 'match_parent' }}>
      {header(p, 'Risk check')}
      {groups.map((g) => (
        <FlexWidget
          key={g.label}
          style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}
        >
          <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', flexGap: 6 }}>
            <FlexWidget style={{ backgroundColor: g.color, borderRadius: 4, height: 8, width: 8 }} />
            <TextWidget style={{ color: p.ink, fontSize: 12 }} text={g.label} />
          </FlexWidget>
          <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', flexGap: 3 }}>
            {g.list.slice(0, 3).map((item) => (
              <FlexWidget key={item.mint}>{logo(item, p, 16)}</FlexWidget>
            ))}
            <TextWidget style={{ color: p.ink, fontSize: 14, fontWeight: '700', marginLeft: 3 }} text={String(g.list.length)} />
          </FlexWidget>
        </FlexWidget>
      ))}
      <TextWidget style={{ color: p.muted, fontSize: 10 }} text={`${items.length} watched`} />
    </FlexWidget>,
  )
}

export function renderRiskBoard(items: WatchItem[]) {
  return { dark: buildRisk(items, DARK), light: buildRisk(items, LIGHT) }
}

// 4x1: up to four tokens with logo, symbol and 24 hour change.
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
          style={{ alignItems: 'center', flex: 1, flexDirection: 'row', flexGap: 6, justifyContent: 'center' }}
        >
          {logo(item, p, 24)}
          <FlexWidget style={{ flexDirection: 'column' }}>
            <TextWidget maxLines={1} style={{ color: p.ink, fontSize: 12, fontWeight: '700' }} text={item.symbol} truncate="END" />
            <TextWidget
              style={{ color: changeColor(item.last.change24h, p), fontSize: 11, fontWeight: '700' }}
              text={formatSignedPercent(item.last.change24h)}
            />
          </FlexWidget>
        </FlexWidget>
      ))}
    </FlexWidget>
  )
}

export function renderTicker(items: WatchItem[]) {
  return { dark: buildTicker(items, DARK), light: buildTicker(items, LIGHT) }
}

// ---------- Token chart (4x2): the main token with a large 24 hour chart ----------

function buildChart(item: WatchItem | undefined, p: Palette, widthDp: number) {
  if (!item) return emptyShell(p, 'Watch a token to see its chart here.')
  const change = item.last.change24h
  const chart = spark(item, p, Math.max(180, Math.round(widthDp - 28)), 54)
  return shell(
    p,
    `mintseer://token/${item.mint}`,
    <FlexWidget style={{ flexDirection: 'column', height: 'match_parent', justifyContent: 'space-between', width: 'match_parent' }}>
      <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}>
        <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', flexGap: 8 }}>
          {logo(item, p, 34)}
          <FlexWidget style={{ flexDirection: 'column' }}>
            <TextWidget maxLines={1} style={{ color: p.ink, fontSize: 15, fontWeight: '700' }} text={item.symbol} truncate="END" />
            <TextWidget maxLines={1} style={{ color: p.muted, fontSize: 10 }} text={item.name} truncate="END" />
          </FlexWidget>
        </FlexWidget>
        <FlexWidget style={{ alignItems: 'flex-end', flexDirection: 'column' }}>
          <TextWidget style={{ color: p.ink, fontSize: 18, fontWeight: '700' }} text={formatPrice(item.last.priceUsd, { compact: true })} />
          <TextWidget style={{ color: changeColor(change, p), fontSize: 12, fontWeight: '700' }} text={`${formatSignedPercent(change)} 24h`} />
        </FlexWidget>
      </FlexWidget>
      {chart ?? <TextWidget style={{ color: p.muted, fontSize: 11 }} text="The chart appears after the next refresh." />}
      <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}>
        <TextWidget style={{ color: p.muted, fontSize: 10 }} text={cap(item) || 'Market cap not reported'} />
        <TextWidget
          style={{ color: p.muted, fontSize: 10 }}
          text={item.last.liquidityUsd ? `Pools ${formatUsd(item.last.liquidityUsd)}` : ''}
        />
        <TextWidget style={{ color: levelColor(item.level, p), fontSize: 10, fontWeight: '700' }} text={`${item.level} risk`} />
      </FlexWidget>
    </FlexWidget>,
  )
}

export function renderTokenChart(items: WatchItem[], _heightDp: number, widthDp = 300) {
  return { dark: buildChart(items[0], DARK, widthDp), light: buildChart(items[0], LIGHT, widthDp) }
}

// ---------- Copy feed (4x2): what the traders you follow just did ----------

function ago(at: number) {
  const minutes = Math.max(0, Math.round((Date.now() - at) / 60_000))
  if (minutes < 60) return `${minutes}m`
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)}h`
  return `${Math.round(minutes / 1440)}d`
}

function buildCopy(traders: TraderItem[], maxRows: number, p: Palette) {
  if (!traders.length) return emptyShell(p, 'Follow a trader in Mintseer to see their trades here.', 'mintseer://watch')
  const rows = traders
    .flatMap((t) => t.recent.map((trade) => ({ t, trade })))
    .sort((a, b) => b.trade.at - a.trade.at)
    .slice(0, maxRows)
  return shell(
    p,
    'mintseer://watch',
    <FlexWidget style={{ flexDirection: 'column', height: 'match_parent', width: 'match_parent' }}>
      {header(p, 'Traders you follow', `${traders.length} followed`)}
      {rows.length ? (
        rows.map(({ t, trade }) => (
          <FlexWidget
            clickAction="OPEN_URI"
            clickActionData={{ uri: `mintseer://token/${trade.mint}` }}
            key={trade.tx}
            style={{
              alignItems: 'center',
              borderTopColor: p.line,
              borderTopWidth: 1,
              flexDirection: 'row',
              justifyContent: 'space-between',
              paddingVertical: 6,
              width: 'match_parent',
            }}
          >
            <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', flexGap: 8 }}>
              {logo({ mint: trade.mint, symbol: trade.symbol }, p, 26)}
              <FlexWidget style={{ flexDirection: 'column' }}>
                <TextWidget
                  maxLines={1}
                  style={{ color: trade.kind === 'buy' ? p.up : p.down, fontSize: 13, fontWeight: '700' }}
                  text={`${trade.kind === 'buy' ? 'Bought' : 'Sold'} ${trade.symbol}`}
                  truncate="END"
                />
                <TextWidget maxLines={1} style={{ color: p.muted, fontSize: 10 }} text={`${t.label}, ${ago(trade.at)} ago`} truncate="END" />
              </FlexWidget>
            </FlexWidget>
            <TextWidget style={{ color: p.ink, fontSize: 13, fontWeight: '600' }} text={formatUsd(trade.usd)} />
          </FlexWidget>
        ))
      ) : (
        <TextWidget style={{ color: p.muted, fontSize: 12 }} text="No trades seen yet. They show up after the next check." />
      )}
    </FlexWidget>,
  )
}

export function renderCopyFeed(traders: TraderItem[], heightDp: number) {
  const maxRows = Math.max(1, Math.min(6, Math.floor((heightDp - 50) / 42)))
  return { dark: buildCopy(traders, maxRows, DARK), light: buildCopy(traders, maxRows, LIGHT) }
}

// ---------- Portfolio (4x2): what your wallet is worth, today's move, profit and the biggest holdings ----------

// Full money with cents up to $100,000 ($1,284.20), short above it ($1.3M), in the display currency.
function money(valueUsd: number, signed = false) {
  const { perUsd, symbol } = getDisplayCurrency()
  const value = valueUsd * perUsd
  const sign = value < 0 ? '-' : signed && value > 0 ? '+' : ''
  const abs = Math.abs(value)
  if (abs >= 100_000) return `${sign}${formatUsd(abs / perUsd)}`
  return `${sign}${symbol}${abs.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
}

function toneOf(value: number | null, p: Palette) {
  return value === null || Math.abs(value) < 0.005 ? p.muted : value > 0 ? p.up : p.down
}

function buildPortfolio(snapshot: PortfolioSnapshot | null, hasWallet: boolean, hidden: boolean, heightDp: number, p: Palette) {
  if (!hasWallet) return emptyShell(p, 'Make or connect a wallet in Mintseer to see what it is worth here.', 'mintseer://wallet')
  if (!snapshot) return emptyShell(p, 'Reading your wallet. Tap to open Mintseer if this stays empty.', 'mintseer://wallet')
  const show = (text: string) => (hidden ? '****' : text)
  const time = new Date(snapshot.updatedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  const today =
    snapshot.changeUsd === null
      ? 'No price move data for today'
      : `${show(money(snapshot.changeUsd, true))} today (${formatSignedPercent(snapshot.changePct)})`
  const profit = [
    snapshot.realizedUsd !== null ? { label: 'Realized', value: snapshot.realizedUsd } : null,
    snapshot.unrealizedUsd !== null ? { label: 'Unrealized', value: snapshot.unrealizedUsd } : null,
  ].filter((x): x is { label: string; value: number } => x !== null)
  return shell(
    p,
    'mintseer://wallet',
    <FlexWidget style={{ flexDirection: 'column', height: 'match_parent', width: 'match_parent' }}>
      {header(p, 'Portfolio', `Updated ${time}`)}
      <TextWidget
        maxLines={1}
        style={{ color: p.muted, fontSize: 11 }}
        text={
          snapshot.label.includes(shortAddress(snapshot.address))
            ? snapshot.label
            : `${snapshot.label}, ${shortAddress(snapshot.address)}`
        }
        truncate="END"
      />
      <TextWidget style={{ color: p.ink, fontSize: 24, fontWeight: '700' }} text={show(money(snapshot.total))} />
      <TextWidget style={{ color: toneOf(snapshot.changeUsd, p), fontSize: 12, fontWeight: '600' }} text={today} />
      {heightDp >= 140 && profit.length ? (
        <FlexWidget style={{ flexDirection: 'row', flexGap: 14, marginTop: 6 }}>
          {profit.map((x) => (
            <FlexWidget key={x.label} style={{ flexDirection: 'row', flexGap: 4 }}>
              <TextWidget style={{ color: p.muted, fontSize: 11 }} text={`${x.label} profit`} />
              <TextWidget style={{ color: toneOf(x.value, p), fontSize: 11, fontWeight: '700' }} text={show(money(x.value, true))} />
            </FlexWidget>
          ))}
        </FlexWidget>
      ) : null}
      {heightDp >= 175 && snapshot.top.length ? (
        <FlexWidget
          style={{ borderTopColor: p.line, borderTopWidth: 1, flexDirection: 'row', flexGap: 12, marginTop: 8, paddingTop: 8, width: 'match_parent' }}
        >
          {snapshot.top.map((h) => (
            <FlexWidget
              clickAction="OPEN_URI"
              clickActionData={{ uri: `mintseer://token/${h.mint}` }}
              key={h.mint}
              style={{ alignItems: 'center', flexDirection: 'row', flexGap: 5 }}
            >
              {logo(h, p, 18)}
              <TextWidget maxLines={1} style={{ color: p.ink, fontSize: 11, fontWeight: '700' }} text={h.symbol} truncate="END" />
              <TextWidget style={{ color: p.muted, fontSize: 11 }} text={show(formatUsd(h.valueUsd))} />
            </FlexWidget>
          ))}
        </FlexWidget>
      ) : null}
      {heightDp >= 150 ? <TextWidget style={{ color: p.muted, fontSize: 9, marginTop: 6 }} text="Data provided by CoinGecko" /> : null}
    </FlexWidget>,
  )
}

export function renderPortfolio(snapshot: PortfolioSnapshot | null, hasWallet: boolean, hidden: boolean, heightDp: number) {
  return {
    dark: buildPortfolio(snapshot, hasWallet, hidden, heightDp, DARK),
    light: buildPortfolio(snapshot, hasWallet, hidden, heightDp, LIGHT),
  }
}
