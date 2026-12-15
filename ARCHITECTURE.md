# How Mintseer is built

Seven diagrams, from the big picture down to single flows. On GitHub each diagram has zoom and move buttons (and
can be opened full screen), so you can drag around the larger ones.

1. [The whole system](#1-the-whole-system)
2. [Checking a token](#2-checking-a-token)
3. [Buying or selling](#3-buying-or-selling)
4. [Using a dApp in the built-in browser](#4-using-a-dapp-in-the-built-in-browser)
5. [Staying online on blocked networks](#5-staying-online-on-blocked-networks)
6. [Alerts in the background](#6-alerts-in-the-background)
7. [Tap to pay with any token](#7-tap-to-pay-with-any-token)

Nothing here runs on a developer's computer. The app runs on the phone, the proxy runs on Cloudflare (two hosts), and
releases are served by GitHub.

## 1. The whole system

The phone talks to one small proxy that holds the CoinGecko key, straight to Solana when it can, and to the
person's own wallet app for every signature, or, for a wallet created in Mintseer, signs on the phone after the
phone's lock with a key that never leaves it.

```mermaid
flowchart TB
  subgraph Phone["Android phone: Seeker or any Android 7+"]
    direction LR
    Wallet["Your wallet app<br/>Seed Vault, Phantom, Solflare"]
    App["Mintseer app<br/>Scan, Explore, Watch,<br/>Wallet, Browser"]
    BG["Background check<br/>about every 15 min"]
    Widgets["Widgets and<br/>local notifications"]
    App -- "every signature" --> Wallet
    BG --> Widgets
  end

  subgraph Cloudflare["Cloudflare: the Mintseer proxy, no server to run"]
    direction LR
    W["workers.dev<br/>primary"]
    P["pages.dev<br/>backup, same code"]
  end

  subgraph Sources["Data sources"]
    direction LR
    CG["CoinGecko API"]
    JUP["Jupiter API"]
    RPC["Solana RPC"]
  end

  subgraph GitHub["GitHub"]
    GH["Releases: Mintseer.apk<br/>and this source code"]
  end

  App -- "market data, quotes" --> Cloudflare
  BG --> Cloudflare
  Cloudflare -- "holds the CoinGecko key" --> Sources
  App -. "Solana calls, direct first" .-> RPC
  App -. "update card" .-> GH
```

| Part | Where it lives | Code |
|---|---|---|
| Android app | the phone | `src/` (Expo, React Native, Solana Kit) |
| Proxy, primary | Cloudflare Workers, `mintseer-proxy.mintseer-proxy.workers.dev` | `worker/src/` |
| Proxy, backup | Cloudflare Pages Function, `mintseer-api.pages.dev` | `worker/node/pages-function.ts` |
| Website | GitHub Pages | `docs/` |
| APK downloads | GitHub Releases | `releases/latest/download/Mintseer.apk` |

## 2. Checking a token

One tap starts every lookup at once. Each answer feeds the checks it is needed for, and a source that fails only
turns its own checks into "No data".

```mermaid
flowchart TD
  In["Paste an address, scan a QR code,<br/>or tap a token"] --> Fetch

  subgraph Fetch["Fetched at the same time"]
    direction LR
    T["CoinGecko token<br/>price, market cap, pools"]
    I["CoinGecko token info<br/>socials, trust score, holders"]
    H["CoinGecko top holders<br/>and holder history"]
    TR["CoinGecko recent trades"]
    S["CoinGecko lookalike search"]
    M["Solana mint account<br/>mint and freeze power, Token-2022 rules"]
    Q["Jupiter quotes<br/>can it be bought and sold back"]
  end

  Fetch --> Facts["Token facts"]
  Facts --> Checks["19 checks in 4 groups<br/>Token safety, Background, Trading, Holders"]
  Checks --> Score["Risk score 0 to 100<br/>a fail adds its weight, a caution a third"]
  Score --> Word{"Verdict"}
  Word -->|"under 20"| OK["Looks OK"]
  Word -->|"20 to 44"| Care["Be careful"]
  Word -->|"45 to 69, or a key check failed"| Risky["Risky"]
  Word -->|"70 or more"| Avoid["Avoid"]
```

Two details that keep real projects from looking like scams:

- **Who holds a power matters.** A mint or freeze authority held by a program-derived address (only a program's own
  rules can use it, as with SKR staking rewards or liquid staking) is a caution. One held by an ordinary wallet key
  is a fail. See `src/features/scan/util/holder-kind.ts`.
- **Big holders are split.** Pools, staking vaults and shared vaults are counted apart from personal wallets, and
  only the personal share is judged. See `src/features/scan/util/risk-rules.ts`.

## 3. Buying or selling

Mintseer checks the balance before the wallet opens, checks the transaction Jupiter built, and asks the wallet app
for one approval. The wallet signs; Mintseer sends, waiting until it is back on screen and retrying through the proxy
so a short network gap right after the wallet cannot lose an approved swap. Tested end to end on mainnet.

```mermaid
sequenceDiagram
  autonumber
  actor You
  participant App as Mintseer
  participant Proxy as Mintseer proxy
  participant Jup as Jupiter
  participant WalletApp as Your wallet app
  participant Sol as Solana

  You->>App: Buy or sell, pick an amount
  App->>Proxy: Quote
  Proxy->>Jup: Quote
  Jup-->>App: Price, route, price impact
  App->>Sol: Balance of the signing wallet
  alt Not enough SOL or tokens
    App-->>You: Plain reason, wallet never opens
  else Enough
    App->>Proxy: Build the swap
    Proxy->>Jup: Swap transaction for your address
    Jup-->>App: Unsigned transaction
    App->>App: Check it: you pay the fee, you are the only signer, only Jupiter and standard programs
    App->>WalletApp: Approve and sign (one visit)
    WalletApp->>You: Shows what will happen
    You->>WalletApp: Approve
    alt Wallet signs (Phantom, Seed Vault, most wallets)
      WalletApp-->>App: Signed transaction
      App->>Sol: Send, after the app is back in front, retried through the proxy
      Sol-->>App: Signature
    else Wallet can only sign and send
      WalletApp->>Sol: Send over the wallet's own connection
      WalletApp-->>App: Signature
    end
    App-->>You: Swap sent, link to Solscan
  end
```

If the wallet app says Mintseer's saved approval is no longer valid, Mintseer asks for a fresh approval and signs
again in the same visit. Every wallet and network error is turned into a plain sentence by
`src/features/shell/data-access/friendly-error.ts`.

## 4. Using a dApp in the built-in browser

Sites see a wallet called Mintseer. It holds no key: every request goes to the person's own wallet app.

```mermaid
sequenceDiagram
  autonumber
  actor You
  participant Site as dApp page (Jupiter, Raydium)
  participant Bridge as Mintseer wallet in the page
  participant Native as Mintseer app
  participant WalletApp as Your wallet app

  You->>Site: Connect wallet, pick Mintseer
  Site->>Bridge: connect
  Bridge->>Native: Request with this tab's secret
  Native->>Native: Site check: official address or a fake copy?
  Native->>You: Connect to this site?
  You->>Native: Connect
  Native-->>Site: Your address
  Site->>Bridge: Sign this transaction
  Bridge->>Native: Request
  Native->>WalletApp: Approve and sign
  WalletApp->>You: Shows the request
  You->>WalletApp: Approve or reject
  WalletApp-->>Native: Result
  Native-->>Site: Signed, or "rejected" in the site's own words
```

Code: `src/features/browser/` (bridge script, site check, connected apps).

## 5. Staying online on blocked networks

Some mobile carriers block `*.workers.dev` or cannot reach the public Solana host. The app works around both
without the person doing anything. A busy Solana host is skipped for that kind of call for 20 seconds, a silent one
for two minutes, so one slow host never holds a screen up.

```mermaid
flowchart TD
  Start["App starts"] --> Race["Ask both proxy hosts for /health"]
  Race -->|"first to answer"| Keep["Use that host and remember it"]
  Keep --> Call["Every data call"]
  Call -->|"host stops answering"| Other["Try the other host once"]
  Other --> Call

  RPCStart["A Solana read"] --> Pick["The host that serves this call best<br/>official host or PublicNode, direct"]
  Pick -->|"answers"| Done["Answer"]
  Pick -->|"no answer in 1.5 s, or refused"| Next["The next host is asked too<br/>first answer wins"]
  Next --> Done
  Next -->|"still nothing"| ViaProxy["Same call through the proxy"]
  ViaProxy --> Done
```

Code: `src/features/api/api-client.ts` and `src/features/api/solana-rpc.ts`.

## 6. Alerts in the background

Android wakes the app about every 15 minutes at best (the system decides). Each run is short and sends local
notifications; nothing is pushed from a server.

```mermaid
flowchart LR
  Tick["Android background task"] --> WL{"Watching tokens?"}
  WL -->|"yes"| Refresh["One call for all watched tokens<br/>price, market cap, pools, mint and freeze"]
  Refresh --> Compare["Compare with your alert settings<br/>targets, moves, pool drains, safety changes"]
  Compare --> Notify["Local notification"]
  Refresh --> Widget["Update home screen widgets"]
  Tick --> TRD{"Following traders?"}
  TRD -->|"yes"| Trades["Their newest trades"]
  Trades --> Notify
  Tick --> Upd["New Mintseer release?<br/>at most twice a day"]
  Upd --> Notify
```

Code: `src/features/watch/data-access/background-check.ts`, `refresh-watchlist.ts` and
`src/features/copy/data-access/refresh-traders.ts`.

## 7. Tap to pay with any token

A shop prices in its own currency; the customer pays with whatever token they hold; the shop receives USDC. The
request is a standard Solana Pay link, so other Solana Pay wallets can pay it in USDC too. Tested on mainnet: a
0.05 USDC payment made by swapping SOL through the live proxy, found by the shop-side watcher.

```mermaid
sequenceDiagram
  autonumber
  actor Shop
  participant ShopApp as Mintseer (shop)
  participant CG as CoinGecko
  actor Customer
  participant App as Mintseer (customer)
  participant Jup as Jupiter
  participant WalletApp as Customer's wallet app
  participant Sol as Solana

  Shop->>ShopApp: Price in own currency
  ShopApp->>CG: simple/price, USDC in that currency
  ShopApp-->>Customer: QR code or NFC sticker, solana:shop?amount=USDC
  Customer->>App: Scan or tap
  App->>Sol: Shop's USDC account: open, missing or frozen
  App->>CG: Prices and pool money of the tokens the customer holds
  App-->>Customer: Tokens that can pay, thin markets left out
  Customer->>App: Pick a token, Pay
  alt Paying in USDC
    App->>App: TransferChecked to the shop, with the request's reference keys
  else Paying with another token
    App->>Jup: ExactOut quote and swap, output to the shop's USDC account
    Jup-->>App: Unsigned transaction
    App->>App: Check it: only signer, known programs, the shop's account is in it
  end
  App->>WalletApp: Approve (one visit)
  WalletApp-->>App: Signed
  App->>Sol: Send
  ShopApp->>Sol: Watch the shop's USDC account
  Sol-->>ShopApp: USDC arrived
  ShopApp-->>Shop: Paid
```

Code: `src/features/pay/` (`data-access/solana-pay.ts` for links, amounts, the USDC transfer and the watcher) and
the proxy's `destinationTokenAccount` pass-through in `worker/src/jupiter.ts`.
