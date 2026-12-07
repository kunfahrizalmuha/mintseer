// The parts of CoinGecko onchain (GeckoTerminal) responses that Mintseer reads. Numbers arrive as strings.

export type CgResource<A> = { id: string; type: string; attributes: A; relationships?: Record<string, CgRelation> }
export type CgRelation = { data: { id: string; type: string } | { id: string; type: string }[] | null }
export type CgDocument<A, I = unknown> = { data: CgResource<A>; included?: CgResource<I>[] }
export type CgList<A, I = unknown> = { data: CgResource<A>[]; included?: CgResource<I>[]; meta?: unknown }

export type CgTokenAttributes = {
  address: string
  name: string
  symbol: string
  decimals: number
  image_url: string | null
  coingecko_coin_id: string | null
  total_supply: string | null
  normalized_total_supply: string | null
  price_usd: string | null
  fdv_usd: string | null
  total_reserve_in_usd: string | null
  volume_usd: { h24: string | null } | null
  market_cap_usd: string | null
}

export type CgTokenInfoAttributes = {
  address: string
  name: string
  symbol: string
  image_url: string | null
  coingecko_coin_id: string | null
  websites: string[] | null
  discord_url: string | null
  telegram_handle: string | null
  twitter_handle: string | null
  description: string | null
  gt_score: number | null
  gt_score_details: Record<string, number> | null
  gt_verified: boolean | null
  categories: string[] | null
  holders: {
    count: number | null
    distribution_percentage: Record<string, string | null> | null
    last_updated: string | null
  } | null
  mint_authority: string | null
  freeze_authority: string | null
  is_honeypot: string | boolean | null
  developer_address: string | null
  developer_holding_percentage: string | null
}

export type CgTxWindow = { buys: number; sells: number; buyers: number; sellers: number }

export type CgPoolAttributes = {
  address: string
  name: string
  pool_created_at: string | null
  base_token_price_usd: string | null
  reserve_in_usd: string | null
  fdv_usd: string | null
  market_cap_usd: string | null
  price_change_percentage: Partial<Record<'m5' | 'm15' | 'm30' | 'h1' | 'h6' | 'h24', string | null>> | null
  transactions: Partial<Record<'m5' | 'm15' | 'm30' | 'h1' | 'h6' | 'h24', CgTxWindow>> | null
  volume_usd: Partial<Record<'m5' | 'm15' | 'm30' | 'h1' | 'h6' | 'h24', string | null>> | null
  locked_liquidity_percentage?: string | null
}

export type CgDexAttributes = { name: string }

export type CgHolder = {
  rank: number
  address: string
  label: string | null
  amount: string | null
  percentage: string | null
  value: string | null
}

export type CgTopHoldersAttributes = { last_updated_at: string | null; holders: CgHolder[] }

export type CgHoldersChartAttributes = { token_holders_list: [string, number | string][] }

export type CgTradeAttributes = {
  pool_address: string
  tx_from_address: string
  kind: 'buy' | 'sell'
  volume_in_usd: string | null
  block_timestamp: string
  tx_hash?: string | null
  pool_dex?: string | null
  from_token_amount?: string | null
  to_token_amount?: string | null
}

export type CgSimplePriceAttributes = { token_prices: Record<string, string | null> }

export type CgSearchTokenAttributes = {
  address: string
  name: string
  symbol: string
  coingecko_coin_id?: string | null
}
