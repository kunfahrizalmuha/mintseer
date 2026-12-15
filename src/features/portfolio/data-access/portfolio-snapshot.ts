import { createMMKV } from 'react-native-mmkv'

import { apiGet } from '@/features/api/api-client'
import { toNumber } from '@/features/scan/util/format'
import { profilesStore, settingsStore } from '@/features/settings/data-access/app-store'
import { fetchWalletHoldings, type Holding, type WalletHoldings } from '@/features/wallet/data-access/wallet-chain'
import { cacheWidgetLogos } from '@/features/watch/widget/widget-logos'

// What the Portfolio home-screen widget shows: the active wallet's value, how much it moved today, its profit, and
// the holdings worth the most. Kept on the phone, because Android draws widgets while the app is closed. It is
// written whenever the Wallet tab reads the wallet, and refreshed by the widget itself about every 30 minutes.

export type PortfolioSnapshot = {
  address: string
  label: string
  total: number
  // Today's move in dollars and percent, from each holding's own 24 hour price change. Null when no holding has one.
  changeUsd: number | null
  changePct: number | null
  top: { mint: string; symbol: string; valueUsd: number }[]
  tokens: number
  // Profit from CoinGecko's wallet analysis: realized (sold) and unrealized (still held). Null when it has none.
  realizedUsd: number | null
  unrealizedUsd: number | null
  updatedAt: number
}

type PnlDoc = { data?: { attributes?: { total_realized_pnl_usd?: number | string; total_unrealized_pnl_usd?: number | string } } }

const storage = createMMKV({ id: 'mintseer-portfolio-widget' })
const KEY = 'snapshot'
const PLACED = 'placed'

export async function fetchWalletPnl(address: string) {
  const doc = await apiGet<PnlDoc>(`/v1/cg/onchain/wallets/${address}/pnl`, { networks: 'solana' })
  return doc?.data?.attributes ?? null
}

export function getPortfolioSnapshot(): PortfolioSnapshot | null {
  const raw = storage.getString(KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as PortfolioSnapshot
  } catch {
    return null
  }
}

// Whether amounts are hidden in the app (Settings, Hide balances). The widget hides them too.
export function balancesHidden() {
  return Boolean(settingsStore.get().hideBalances)
}

// The wallet the app shows on its Wallet tab. A widget update that runs while the app is closed loads the stores
// from the phone's storage first, so this is current either way.
export function activeWallet() {
  const { active, items } = profilesStore.get()
  const profile = items.find((p) => p.address === active) ?? items[0]
  return profile ? { address: profile.address, label: profile.label } : null
}

// Android tells the widget when it is placed or removed; only a placed widget makes the background check read the
// wallet, so nobody pays for network calls they never see.
export function setPortfolioWidgetPlaced(placed: boolean) {
  storage.set(PLACED, placed)
}

export function isPortfolioWidgetPlaced() {
  return storage.getBoolean(PLACED) ?? false
}

function todayMove(holdings: Holding[]) {
  let now = 0
  let before = 0
  for (const h of holdings) {
    if (h.valueUsd === null || h.change24h === null || !Number.isFinite(h.change24h) || h.change24h <= -100) continue
    now += h.valueUsd
    before += h.valueUsd / (1 + h.change24h / 100)
  }
  if (!(before > 0)) return { changePct: null, changeUsd: null }
  return { changePct: ((now - before) / before) * 100, changeUsd: now - before }
}

export function buildPortfolioSnapshot(
  wallet: { address: string; label: string },
  data: WalletHoldings,
  pnl: { realizedUsd: number | null; unrealizedUsd: number | null },
): PortfolioSnapshot {
  const priced = data.holdings.filter((h) => h.valueUsd !== null && h.valueUsd > 0)
  return {
    address: wallet.address,
    label: wallet.label,
    ...todayMove(priced),
    realizedUsd: pnl.realizedUsd,
    tokens: data.holdings.length,
    top: priced.slice(0, 3).map((h) => ({ mint: h.mint, symbol: h.symbol, valueUsd: h.valueUsd ?? 0 })),
    total: data.total,
    unrealizedUsd: pnl.unrealizedUsd,
    updatedAt: Date.now(),
  }
}

export function savePortfolioSnapshot(snapshot: PortfolioSnapshot, logos: { mint: string; imageUrl: string | null }[] = []) {
  storage.set(KEY, JSON.stringify(snapshot))
  void cacheWidgetLogos(logos)
}

// The Wallet tab already read the balances; keep them for the widget without asking the network again. Profit is
// kept from the last full refresh of the same wallet.
export function rememberPortfolio(wallet: { address: string; label: string }, data: WalletHoldings) {
  const last = getPortfolioSnapshot()
  const same = last?.address === wallet.address
  const snapshot = buildPortfolioSnapshot(wallet, data, {
    realizedUsd: same ? last.realizedUsd : null,
    unrealizedUsd: same ? last.unrealizedUsd : null,
  })
  savePortfolioSnapshot(snapshot, logosOf(data))
  return snapshot
}

function logosOf(data: WalletHoldings) {
  return data.holdings.slice(0, 3).map((h) => ({ imageUrl: h.image, mint: h.mint }))
}

// A full read for the widget: balances from Solana, prices and profit from CoinGecko.
export async function refreshPortfolioSnapshot(): Promise<PortfolioSnapshot | null> {
  const wallet = activeWallet()
  if (!wallet) {
    storage.remove(KEY)
    return null
  }
  const [data, pnl] = await Promise.all([fetchWalletHoldings(wallet.address), fetchWalletPnl(wallet.address).catch(() => null)])
  const snapshot = buildPortfolioSnapshot(wallet, data, {
    realizedUsd: toNumber(pnl?.total_realized_pnl_usd ?? null),
    unrealizedUsd: toNumber(pnl?.total_unrealized_pnl_usd ?? null),
  })
  savePortfolioSnapshot(snapshot, logosOf(data))
  return snapshot
}
