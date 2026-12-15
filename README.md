<p align="center">
  <img src="brand/logo/mintseer-lockup-dark.png" width="360" alt="Mintseer">
</p>

<h3 align="center">Your Solana tokens, watched from your pocket.</h3>

<p align="center">
  An Android app for the Solana Seeker. Scan a token's QR code with the camera for a verdict in plain words, then
  get background alerts, home-screen widgets and a dApp browser that flags phishing sites. Sign with your own wallet
  app through Mobile Wallet Adapter, or create wallets right in Mintseer, as many as you like, with the key kept on
  the phone. New in 1.5: create and import wallets, and Add money (card, Google Pay or an exchange) with no sign-up. Since 1.4: Tap to pay, where a shop prices in its
  own currency and you pay with any token you hold, settled in USDC.
</p>

<p align="center">
  <a href="https://github.com/kunfahrizalmuha/mintseer/releases/latest/download/Mintseer.apk"><b>Download the APK</b></a>
  &nbsp;|&nbsp;
  <a href="https://kunfahrizalmuha.github.io/mintseer/">Website</a>
  &nbsp;|&nbsp;
  <a href="https://www.youtube.com/watch?v=MAJP7iP-TJc">Demo video</a>
  &nbsp;|&nbsp;
  <a href="#try-it-in-three-minutes">Try it in three minutes</a>
  &nbsp;|&nbsp;
  <a href="ARCHITECTURE.md">Architecture</a>
  &nbsp;|&nbsp;
  <a href="#run-it-yourself">Build it yourself</a>
  &nbsp;|&nbsp;
  <a href="#security">Security</a>
</p>

<p align="center">
  <a href="https://github.com/kunfahrizalmuha/mintseer/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/kunfahrizalmuha/mintseer?color=3D8BFF&label=release"></a>
  <img alt="Platform: Android 7 or newer" src="https://img.shields.io/badge/Android-7%2B-34D399">
  <a href="LICENSE"><img alt="License: Apache 2.0" src="https://img.shields.io/badge/license-Apache%202.0-9BA1AC"></a>
</p>

<p align="center">
  <img src="docs/gifs/check.gif" width="230" alt="Screen recording: pasting a token address and getting the check">
  <img src="docs/gifs/report.gif" width="230" alt="Screen recording: reading a token report from verdict to checks">
  <img src="docs/gifs/watch.gif" width="230" alt="Screen recording: watching a token, editing its alerts and adding widgets">
</p>

## What it is

Point the camera at a token QR code, paste an address or tap a trending token. In a few seconds Mintseer runs 19
checks on CoinGecko, Jupiter and Solana data and answers in plain words: **Looks OK**, **Be careful**, **Risky** or
**Avoid**. Then you can watch the token in the background, get an alert when something changes, see it on a
home-screen widget, and buy or sell it through your own wallet.

Built for the Superteam Earn Long Tail hackathon, Solana Mobile track (Seeker Mobile Apps with CoinGecko Data).
The whole project was built from December 1, 2026 onwards; the public git history starts at the first release,
1.1.1, on December 7.

## Try it in three minutes

No account, no API key and no wallet are needed to see the checks. Works on a Seeker, any Android 7+ phone, or an
Android emulator.

1. **Install.** Download [`Mintseer.apk`](https://github.com/kunfahrizalmuha/mintseer/releases/latest/download/Mintseer.apk)
   and open it. Skip the short tour or read it. It opens by itself only on the first start, and comes back any time
   from the ? button or Settings, How to use Mintseer.
2. **Check a real token.** Paste this address on the Scan tab and tap **Check token**. Expect **Looks OK** (the
   data is live, so a verdict can change):
   ```
   JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN
   ```
3. **Catch a fake.** Now paste this one. It calls itself Seeker (SKR) but is not the SKR listed on CoinGecko, and
   nobody can sell it back. Expect **Avoid**:
   ```
   2Q1vCwW9hN2bcC8a8d4qhZgMyegMgZHPm2E6ivQpeyo2
   ```
   Both also sit under **Try one** on the Scan tab (swipe the row), next to a few random well-known tokens.
4. **Watch it.** On a report, tap **Watch**, allow notifications, then open the Watch tab to edit its alerts and add
   a home screen widget.
5. **Explore.** Explore tab: Trending, New, Top, **Stocks** (tokenized shares on Solana) and News, all from CoinGecko.
6. **Wallet, optional.** Wallet tab, **Create a new wallet**: Mintseer makes a Solana wallet on the phone, shows its
   12 recovery words, checks two of them, and asks for the phone's lock before every payment. Make as many as you
   like, or bring one in with **Import** (Wallets screen). **Connect a wallet app** opens Phantom, Solflare or the
   Seeker wallet instead; on an emulator, install the
   [Solana Mobile Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases/latest/download/fakewallet-v1-release.apk)
   first. You can also add any address as watch-only and open **Wallet X-ray** on it. To try sending without real
   money, switch the network to Devnet (top right of the Wallet tab), tap **Receive**, then **Get 1 devnet SOL for testing**: Solana's faucet now works only on its website, so
   Mintseer copies your address and opens faucet.solana.com.
7. **Add money.** Wallet tab, **Add money**. **Buy with card or Google Pay**: pick SOL or USDC and an amount, and
   MoonPay's checkout opens in a Custom Tab with your address copied for pasting. **Receive crypto**: your QR code
   and address. **Buy at an exchange**: Pintu, Indodax or Tokocrypto in rupiah (bank transfer, QRIS or e-wallet), or
   Coinbase and Binance elsewhere (see [Card and bank deposits](#card-and-bank-deposits)).
8. **Tap to pay.** Wallet tab, **Get paid**: type a price in your currency and tap **Show payment QR**. The QR
   code is a standard Solana Pay request in USDC. On a second phone, scan it with Mintseer's camera (or tap an NFC
   sticker holding the same link): the Pay screen lists the tokens you hold that can cover it, and one approval in
   your wallet pays the shop exactly that much USDC. The first phone turns to **Paid**. With one phone, tap **Copy
   link** on the QR screen, then open **Pay** and paste it. Payments are real, on Solana mainnet.

Swaps and transfers run on Solana mainnet, so they need real SOL; Mintseer checks the balance first and says so
before your wallet opens. To see signing without funds, open the Browser tab, go to
`https://anza-xyz.github.io/wallet-adapter/example/`, pick **Mintseer** in its wallet list and tap **Sign Message**.
Or watch the [demo video](https://www.youtube.com/watch?v=MAJP7iP-TJc).

## A look around

Every image below is a real screen from the app.

| Check a token | Read the answer | Your shortcuts |
|:---:|:---:|:---:|
| <img src="docs/screens/scan-home.webp" width="230" alt="Scan home with intro banners and the address field"> | <img src="docs/screens/report.webp" width="230" alt="Jupiter's report: Looks OK, risk 15 of 100, with jump buttons to each part"> | <img src="docs/screens/shortcuts.webp" width="230" alt="Scan home shortcuts including Pay and Get paid, and the recent checks with their verdicts"> |
| Paste, scan a QR code or tap a banner | One word, a score and 19 explained checks | Add or remove any of 22 shortcuts |

| Every check explained | Alerts per token | Watchlist |
|:---:|:---:|:---:|
| <img src="docs/screens/checks.webp" width="230" alt="Trading and holder checks, each one a sentence"> | <img src="docs/screens/alerts.webp" width="230" alt="The alert editor: targets, move size and direction, price updates, mute"> | <img src="docs/screens/watchlist.webp" width="230" alt="Two watched tokens with their alert settings"> |
| Passed, caution, failed or no data | Price and market cap targets, moves, updates | Background checks and one tap to edit |

| Home screen widgets | dApps in the browser | Connected sites |
|:---:|:---:|:---:|
| <img src="docs/screens/widgets.webp" width="230" alt="The Portfolio widget (wallet value, today's move, profit, biggest holdings) and the Watchlist widget on a home screen"> | <img src="docs/screens/browser-wallets.webp" width="230" alt="Raydium's wallet list inside Mintseer, with Mintseer listed"> | <img src="docs/screens/connected-apps.webp" width="230" alt="Connected apps showing which wallet Jupiter is connected with"> |
| Ten designs, all with token logos | Pick Mintseer, approve in your wallet | Which wallet each site sees |

| Your wallet | Tap to pay | Add money |
|:---:|:---:|:---:|
| <img src="docs/screens/wallet.webp" width="230" alt="Wallet tab: total value, the address, Add money, Receive, Send, Swap and X-ray, and the Tap to pay card"> | <img src="docs/screens/get-paid.webp" width="230" alt="Get paid: a 5 dollar sale for Kopi Kita as a Solana Pay QR code, waiting for the payment"> | <img src="docs/screens/add-money.webp" width="230" alt="Add money: buy SOL or USDC with a card or Google Pay through MoonPay, or receive from another wallet"> |
| Five actions, one tap each | A price in your currency becomes a QR code | Card, Google Pay, another wallet or an exchange |

| A wallet made in Mintseer | Get paid, step by step | Add money, step by step |
|:---:|:---:|:---:|
| <img src="docs/screens/create-wallet.webp" width="230" alt="New wallet: the key stays on this phone, the phone's lock approves every payment, and 12 recovery words"> | <img src="docs/gifs/pay.gif" width="230" alt="Screen recording: typing a price of 5 dollars and a shop name, then the payment QR code"> | <img src="docs/gifs/add-money.gif" width="230" alt="Screen recording: Add money from the Wallet tab, 50 dollars of SOL, MoonPay opening inside Mintseer, and the address copied"> |
| Key on the phone, your lock approves | Type the price, show the QR | MoonPay opens inside Mintseer |

| How-to tour | No wallet yet? | Where links open |
|:---:|:---:|:---:|
| <img src="docs/screens/tour.webp" width="230" alt="The how-to tour popup with a screen recording, Skip and Next"> | <img src="docs/screens/wallet-help.webp" width="230" alt="A guide to install Phantom, Solflare or Backpack and create a wallet"> | <img src="docs/screens/link-chooser.webp" width="230" alt="A popup asking whether to open a link in the Mintseer browser or the phone's browser"> |
| Seven steps with recordings | Install one and create it in 3 steps | Your choice, changeable in Settings |

| Copy traders | Wallet X-ray | Watchlist widget |
|:---:|:---:|:---:|
| <img src="docs/screens/copy-traders.webp" width="230" alt="A followed trader with recent trades and a Copy button on each"> | <img src="docs/screens/xray.webp" width="230" alt="Wallet X-ray: total value, profit, value at risk and holdings"> | <img src="docs/screens/widgets-watchlist.webp" width="230" alt="Watchlist and token grid widgets with logos, sparklines and market cap"> |
| Alerts when they trade, one tap to copy | Any wallet: value, profit, risk | Logos, sparklines, market cap |

<p align="center">
  <img src="docs/gifs/copy.gif" width="230" alt="Screen recording: the busiest traders, following one, and copying a trade">
  <img src="docs/gifs/xray.gif" width="230" alt="Screen recording: picking a wallet to X-ray and reading the result">
  <img src="docs/gifs/browser.gif" width="230" alt="Screen recording: connecting Jupiter through the Mintseer wallet in the browser">
</p>

## Download and verify

1. Download [`Mintseer.apk`](https://github.com/kunfahrizalmuha/mintseer/releases/latest/download/Mintseer.apk)
   from the latest release (Android 7 or newer, about 94 MB).
2. Open it on your phone and allow installs from your browser when Android asks.
3. Optional: check that the APK is signed with the Mintseer release key. The Android SDK's `apksigner` must print
   this SHA-256 certificate fingerprint:

```
apksigner verify --print-certs Mintseer.apk
67:94:C5:34:73:76:8D:0F:57:DE:D8:5E:D7:3C:88:F9:34:7E:4B:04:75:A8:3F:81:AC:C6:3C:8E:21:40:D1:4A
```

## Why it only makes sense on a phone

- **Camera:** scan a token QR code, a Solana Pay code or an explorer link and the check starts.
- **Alerts in the background:** local notifications when the price moves, pool money drains, or minting or freezing
  is switched back on. Android runs the check about every 15 minutes at best; the system decides when.
- **Home-screen widgets:** ten designs, all with token logos and most with a 24 hour sparkline and market cap, from a
  slim one-token strip to a feed of the traders you follow, and a Portfolio widget with what your wallet is worth,
  today's move and your realized and unrealized profit.
- **Haptics:** the phone buzzes differently for a safe and a dangerous result.
- **App shortcuts:** long-press the icon for Scan QR code, Watchlist or New tokens.
- **Wallet in your pocket:** connect Phantom, Solflare or the Seeker wallet with Mobile Wallet Adapter and sign there.
- **Tap to pay at a counter:** the shop's phone shows a QR code, or the shop puts the link on an NFC sticker; the
  customer's phone scans it or taps it, and Mintseer opens the payment.

## The track's five suggested ideas, all built

The Seeker Mobile Apps track lists five ideas to start from. Each one is in the app:

| Suggested idea | Where it is in Mintseer |
|---|---|
| Price alerts that actually arrive | Watch: per-token alerts on price and market cap targets, moves and pool money, checked in the background and sent as phone notifications. A Buy button on the token report and Copy on a trader's trade open a swap in your wallet |
| Scan before you buy | Scan: point the camera at a token QR code or paste an address; 19 checks in plain words (pool money, pool age, mint and freeze authority, big holders, buyers versus sellers), then Buy through your wallet |
| Tap to pay with any token | Wallet, Pay and Get paid: the shop prices in its own money, the customer scans a QR code or taps an NFC sticker and pays with any token, and the shop receives USDC |
| Home-screen portfolio widget | The Portfolio widget (new in 1.5.4): the wallet's value, today's move, realized and unrealized profit and the biggest holdings, kept current in the background. Nine more widgets show the tokens you watch |
| Tokenized stocks in your pocket | Explore, Stocks: tokenized stocks, their value and trading, and their Solana tokens. Each token opens the full check, with its price and pool money, before you buy |

## Features

| Area | What it does |
|---|---|
| Scan | 19 checks with a risk score from 0 to 100, a verdict in plain words, the "assay strip" summary, an animated chart of price or market cap (1H to 90D, with volume, drag to read any point), recent trades and the most active traders, market stats, top holders, trading pools, links, and what changed since your last check. Every section can be hidden or shown, and the app remembers the choice |
| Updates | When a new version is published, the home screen shows an update card with what's new, and the background check sends one notification per version |
| Explore | Token search by name or symbol, "Hot right now" (most buyers in the last hour), trending and new Solana pools with quick risk flags and rank badges, top Solana coins, tokenized stocks (RWA) with their Solana tokens, and crypto news |
| Watch | Background checks (Android runs them about every 15 minutes at best) re-read price, market cap, pool money and mint and freeze authority, and send local notifications. Each token has its own alert editor: price targets, market cap targets, a move alert (5 to 50%, up, down or both), regular price updates (every 15 minutes to daily) and a mute. Ten home-screen widget designs (Portfolio among them), all with token logos and most with a 24 hour sparkline (first six watched tokens) and market cap: watchlist, one token, token chart, token strip, biggest movers, token grid, risk check, ticker and traders you follow |
| Copy traders | Follow any wallet, or pick one from the busiest traders in today's trending tokens. Background checks send an alert when a followed wallet buys or sells (filter by size and side), and each trade has a Copy button that opens a buy or sell of the same token; you choose the amount and approve it in your own wallet. Nothing is traded automatically |
| Wallet X-ray | Pick one of your wallets or paste any address: total value, realized and unrealized profit, share of value in hard-to-sell tokens, holdings with logos and amounts, and recent activity (what was bought, sold, swapped, sent or received, and how much), read live from Solana. Follow or copy the wallet from there |
| Shortcuts and links | The round shortcuts on the Scan home are yours to pick: add or remove any of 22 (Pay, Get paid, Add money, News, Stocks, Top, New, Swap, Send, Receive and more), up to 15 at a time. A token report has jump buttons to each of its parts. Website links ask once whether to open in the Mintseer browser (always a new tab) or the phone's browser, and the choice can be changed in Settings; social links open their own app. The browser warns when the phone's Android System WebView is too old to draw modern dApps correctly |
| First run | An eight-step "how to use" tour with screen recordings of the app (skip or close it). It opens by itself only on the first start; reopen it from the ? button or Settings. The Try one row shows a new mix of real tokens every time, including live trending ones. With no wallet app on the phone, connecting opens a guide to install Phantom, Solflare or Backpack and create a wallet |
| Wallet | Create or import wallets on the phone, as many as you like (12 recovery words, the phone's lock on every payment), or connect a wallet app; several wallets (made in Mintseer, connected or watch-only), total value in any currency, holdings with logos, token amounts and value read live from Solana (a swap shows up the moment it confirms), history in plain words with logos ("Bought PUNCH, 73.23 PUNCH for 0.004 SOL on Jupiter"): buys, sells and token-to-token swaps are read from the wallet's own balance changes, so they show up whatever exchange or router ran them (Jupiter, DFlow, Meteora DLMM, Raydium, Orca, PumpSwap, Pump.fun and others), and zero-value transfers and unrequested NFTs are flagged as likely spam; Add money (exchange steps, QR, card or bank through a licensed partner), receive (QR), send SOL, swap, Wallet X-ray of any address |
| Trade | Buy and sell any token through Jupiter, signed in your wallet with Mobile Wallet Adapter |
| Tap to pay | **Get paid:** type a price in your own currency (any currency CoinGecko prices); Mintseer turns it into USDC at CoinGecko's rate, shows a Solana Pay QR code and watches Solana until the money lands, then shows Paid. A counter QR or NFC sticker without an amount lets the customer type it. **Pay:** scan the shop's QR, tap its NFC sticker or open its link, pick any token you hold (tokens with too little money in their pools are not offered) and approve once in your wallet; the shop receives exactly the USDC it asked for. Payments over 10,000 USDC and frozen USDC accounts are refused before the wallet opens |
| Browser | Tabs with page previews, recents, bookmarks, and 23 verified Solana sites. Every address gets a site check: official sites show a green shield, lookalike phishing addresses (`jup-ag.com`, `phantom-wallet.claim.io`) get a red warning and a prompt before any wallet connect. Every page sees a "Mintseer" wallet (Wallet Standard): connecting and signing open your wallet app (Seed Vault on Seeker, Phantom, Solflare) through Mobile Wallet Adapter, so dApps such as pump.fun work without leaving the app. Wallet buttons that would open a download page open the wallet app instead |
| Settings | Display currency (every fiat currency CoinGecko supports), network, alert thresholds, theme, app lock with biometrics, hide balances, activity log, erase data |
| Seeker | Shows the wallet's `.skr` name. A connected wallet (approved in your wallet app) that holds a Seeker Genesis Token gets a "Seeker verified" badge and an unlimited watchlist; a watch-only address only shows that it holds the token |

## The 19 checks

Printing new tokens, freezing your tokens, hidden Token-2022 rules, honeypot test, selling it back, money in trading
pools, price impact of a buy, swap price versus market, trading activity, buyers versus sellers, real or fake
trading, big holders, creator's share, holders joining or leaving, real token or copycat, trust score, token age,
listed on CoinGecko, website and socials. A failed check adds its weight to the score, a caution adds a third, a check
without data adds nothing and is shown as "No data". Mint and freeze authority and Token-2022 extensions are read
straight from the mint account on Solana; CoinGecko's flags are used when that read fails. A power held by a
program-derived address (only a program's own rules can use it, as with SKR staking rewards or liquid staking
tokens) is a caution, not a failure; one held by an ordinary wallet key fails. The big holders check counts program
accounts (pools, staking and shared vaults) apart from personal wallets and judges the personal share.

## How the CoinGecko API is used

CoinGecko data drives every screen. All calls go through the Mintseer proxy (see below), never from the app with a key.

| Feature | CoinGecko endpoints |
|---|---|
| Token check | `/onchain/networks/solana/tokens/{address}`, `/tokens/{address}/info` (security: mint and freeze authority, honeypot, GT score, holder distribution, creator holding), `/tokens/{address}/pools`, `/tokens/{address}/top_holders`, `/tokens/{address}/holders_chart`, `/tokens/{address}/trades`, `/onchain/simple/networks/solana/token_price/{addresses}`, `/onchain/search/pools` (copycat check) |
| Price chart | `/onchain/networks/solana/tokens/{address}/ohlcv/{timeframe}` |
| Watchlist, alerts, widgets | `/onchain/networks/solana/tokens/multi/{addresses}` |
| Explore | `/onchain/search/pools` (token search), `/onchain/networks/solana/trending_pools`, `/new_pools`, `/coins/markets` (Solana ecosystem), `/coins/{id}`, `/rwas/markets`, `/rwas/{id}`, `/news` |
| Wallet | `/onchain/wallets/{address}/balances` (24 hour change), `/onchain/wallets/{address}/pnl` (X-ray profit), `/onchain/networks/solana/wallets/{address}/trades` (copy traders), `/onchain/networks/solana/tokens/multi/{addresses}` (names, logos and prices for holdings and history). Amounts and history themselves are read from Solana, because the wallet index trails the chain by minutes |
| Currency | `/exchange_rates` |
| Tap to pay | `/simple/price?ids=usd-coin&vs_currencies={currency}` (the shop's price in its own currency, turned into USDC), `/onchain/networks/solana/tokens/multi/{addresses}` (the price of every token the customer holds, and the money in its pools, which decides whether it is liquid enough to pay with) |

CoinGecko is credited wherever its data is shown, with a link to CoinGecko.

Tokens minted minutes ago often have no CoinGecko image yet. For those, the logo comes from Jupiter's token list
(`/v1/icons`, batched and cached) and, failing that, from the token's own on-chain metadata (Metaplex or Token-2022).

## How Solana Mobile is used

- Built from the official `expo-kit-wallet` template (`npx solana-mobile@latest create`).
- **Mobile Wallet Adapter** connects the wallet and signs: Sign In With Solana, message signing, Jupiter swaps
  (Jupiter builds the transaction, Mintseer checks it, the wallet signs it, and Mintseer sends it once it is back in
  front, retrying through the proxy; a wallet that can only sign and send uses `signAndSendTransactions`), and SOL
  transfers.
- **In-app browser:** pages see a "Mintseer" Wallet Standard wallet. Connect and signing requests go to the user's
  wallet app through Mobile Wallet Adapter, or, for a wallet made in Mintseer, to a preview first: the transaction
  is simulated (`simulateTransaction`) and its SOL and token changes for that wallet are shown, with a warning when
  one of its token accounts would change owner. A "message" that decodes as a transaction is refused.
- **Tap to pay (Solana Pay):** a shop's request is a standard Solana Pay link in USDC, shown as a QR code or written
  to an NFC sticker. Mintseer opens `solana:` links from the camera, from other apps and from an NFC tap
  (`NDEF_DISCOVERED`). The customer pays with any token: Jupiter swaps exactly enough of it (`ExactOut`) and the USDC
  goes straight to the shop's account in the same transaction, signed with Mobile Wallet Adapter. Paying in USDC is
  a plain `TransferChecked` that carries the request's reference keys, so any Solana Pay shop can find it. The shop's
  phone watches its USDC account and shows Paid when the money lands.
- **Seeker identity:** `.skr` primary domain and Seeker Genesis Token checks from the Solana Mobile packages.
- **Wallets made in Mintseer:** 12 BIP39 recovery words (`@scure/bip39`), the key derived on `m/44'/501'/0'/0'`
  like Phantom and Solflare (SLIP-0010), kept with `expo-secure-store` (encrypted with a key in the Android
  Keystore, excluded from backups) and used to sign with ed25519 (`@noble/curves`) only after the phone's lock
  (`expo-local-authentication`). Screenshots are blocked while recovery words are on screen. Nothing about the key
  leaves the phone. Connected wallets keep their keys in the wallet app or the Seeker Seed Vault.
- **Add money:** `GET /v1/onramp/providers` says which card partners the proxy has keys for, and
  `GET /v1/onramp/url` returns that partner's checkout link with the wallet address filled in (a MoonPay link is
  signed with HMAC-SHA256 on the server). It opens in the phone's browser. With no partner key, the app links to
  public pages instead (MoonPay's own checkout at `buy.moonpay.com` and the exchanges) after copying the address.

## Architecture

Six diagrams with zoom and move buttons are in **[ARCHITECTURE.md](ARCHITECTURE.md)**: the whole system, checking a
token, buying or selling, the in-app browser's wallet, staying online on blocked networks, and background alerts.
The big picture:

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

The proxy answers only an allowlist of paths and RPC methods (its only writes are building a Jupiter swap and
forwarding transactions the user's wallet signed), so the CoinGecko key cannot be used for anything else, and the key
never ships in the APK.

The same proxy code also runs as a Cloudflare Pages Function on `*.pages.dev`, because some mobile networks (for
example some Indonesian carriers) block `*.workers.dev`. On launch the app asks both hosts for `/health`, keeps
the first one that answers, and switches to the other if it stops answering. Both hosts share the same allowlist
and key handling; the Pages host has a softer rate limit, counted per instance (`worker/node/pages-function.ts`, built with `npm run build:pages`).

Solana reads on mainnet go straight from the phone to the host that serves each call best. Transaction details go
to PublicNode first (it reads many at once but keeps only recent weeks); everything else, including the list of a
wallet's transactions, goes to `api.mainnet-beta.solana.com` (it keeps all history but refuses transaction reads after
a handful per second). If that host has not answered within 1.5 seconds, or refuses, the next one is asked too and
the first answer wins; the last resort is `/v1/rpc` on the proxy, which asks a private Helius RPC first (its key is a
server secret, `SOLANA_RPC_URL`, never in the app), then PublicNode and the official host. A busy host is skipped for that method for 20
seconds, a silent one for two minutes. Sending a transaction keeps one path: the official host, then the proxy
(`src/features/api/solana-rpc.ts`).

## Security

Mintseer reads public data. A wallet you connect signs in its own app; a wallet you create in Mintseer keeps its
key on the phone and signs only after your phone's lock. There is no account to sign up for.

| Area | What protects you |
|---|---|
| Keys | Connected wallets sign in their own app through Mobile Wallet Adapter (Seed Vault on Seeker, Phantom, Solflare). Wallets made in Mintseer keep their recovery words and key on the phone only, encrypted with a key in the Android Keystore; every signature needs the phone's lock, recovery words show only after it, and screenshots are blocked while they are on screen. No key or phrase is ever sent anywhere. Removing such a wallet asks first, since only its recovery words can bring it back. |
| Swaps | Before your wallet opens, Mintseer decodes the swap Jupiter built and stops it unless you pay the fee, you are the only signer, and every instruction calls Jupiter or a standard Solana program (System, Token, Token-2022, associated token accounts, compute budget, memo). |
| Sending SOL | Mintseer checks the balance, the fee and Solana's minimum balance first. When the network check answers, token mints and token accounts are refused as recipients, and a never-used address must receive at least the rent minimum. The full address is shown for confirmation. |
| In-app browser | Every address gets a site check. Lookalike, non-Latin (`xn--`) and unencrypted sites get a warning before connecting and again before signing. A site is connected only after you approve it, and a site's own Disconnect forgets it. Pages cannot open other apps without asking you. |
| Wallet bridge | Each browser tab gets its own secret, so a frame inside a page cannot pose as the page. The page never sees a key. A wallet app shows every request; for a wallet made in Mintseer, Mintseer simulates the transaction first and shows what it does to your SOL and tokens, warns when a token account would be handed to someone else, and refuses messages that are really transactions. |
| Add money | Payments happen on MoonPay's or the exchange's own site, in a Chrome Custom Tab or the phone's browser; Mintseer only copies the wallet address and never sees card or bank details. The public links carry no key or referral code. Partner keys and the link-signing secret, when set, stay on the server. |
| Proxy | The CoinGecko key is a server secret, never in the APK. Only allowlisted read-only paths and parameter names are forwarded, Jupiter requests are validated, Solana RPC has a method allowlist, request bodies are capped, and there is a per-client rate limit (per /64 for IPv6). No CORS, so web pages cannot use it. |
| Updates | The update card only opens this repository's GitHub release pages (a fixed set of link shapes, no `..`), whatever the server says. |
| Privacy | No analytics, ads or crash reporters. Watchlist, history and settings stay on the phone, and Android cloud backup is off. |

The wallet app is still the final check: read what it shows before you approve. Mintseer gives information, not
financial advice. To report a security problem, see [SECURITY.md](SECURITY.md).

## Design and brand

The brand kit lives in [`brand/`](brand/BRAND.md): the mark (an eye whose iris is the assay ring), lockups, app icon,
palette and type (Onest). The design contract is [`DESIGN.md`](DESIGN.md). Every token checked on the phone wears
its 19 checks as a ring around its logo, everywhere that logo appears.

## Run it yourself

Requirements: Node 20 or newer, JDK 17, Android SDK, an Android device or emulator, a Mobile Wallet Adapter wallet
(on an emulator, the [Solana Mobile Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases/latest/download/fakewallet-v1-release.apk)),
and a CoinGecko Pro API key on the **Analyst plan or above**. Several endpoints Mintseer uses are Analyst+, among
them token OHLCV (charts) and the wallet endpoints behind the Wallet tab, Wallet X-ray and Copy traders; on a lower
plan those parts fail. The app also needs your own deployed proxy (step 1); without it, it reaches no server.

```bash
# 1. Proxy
cd worker
npm install
cp .dev.vars.example .dev.vars        # put your CoinGecko Pro API key in it
npx wrangler dev                       # local, or: npx wrangler deploy && npx wrangler secret put COINGECKO_API_KEY

# 2. App
cd ..
npm install
cp .env.example .env                   # EXPO_PUBLIC_API_URL = your proxy URL
npm run android                        # builds the development client and starts it
```

### Card and bank deposits

Buying crypto with a card or a bank transfer is a regulated service, so no provider offers a public, keyless
endpoint that fills in the wallet address: every one of them (MoonPay, Ramp, Coinbase, Onramper, Transak and the
rest that Phantom shows) needs a partner account, and checks the buyer's identity itself.

What works with no account at all (the default since 1.5.1), copying the wallet address first so the buyer pastes it
where the site asks where to send:

| Way | Link | Notes |
|---|---|---|
| Card or Google Pay | `https://buy.moonpay.com/?currencyCode=sol&baseCurrencyCode=idr&baseCurrencyAmount=300000` (or `usdc_sol`) | MoonPay's own checkout: the buyer signs in to MoonPay, and it shows the minimum and fee (its price API answers "Not authorized" without a key). An address in the link is only trusted when a partner signs it ([on-ramp parameters](https://dev.moonpay.com/docs/ramps-sdk-buy-params)). Indonesia is not on MoonPay's [unsupported list](https://support.moonpay.com/customers/docs/moonpays-unsupported-countries). Opened in a Chrome Custom Tab, because Google Pay is off inside a WebView unless the app enables it ([Google Pay in WebView](https://developers.google.com/pay/api/android/guides/recipes/using-android-webview)). |
| Exchange, Indonesia | [Pintu](https://pintu.co.id/), [Indodax](https://indodax.com/), [Tokocrypto](https://www.tokocrypto.com/) | Rupiah by bank transfer, QRIS or e-wallet, all supervised by OJK. Binance, Coinbase and OKX are blocked in Indonesia, and Ramp does not serve it ([supported countries](https://support.ramp.network/en/articles/433-what-countries-do-you-support)). |
| Exchange, other countries | [Coinbase](https://www.coinbase.com/), [Binance](https://www.binance.com/) | Buy, then withdraw on the Solana network. |

Wallets like Phantom show a price and a minimum before opening MoonPay, Topper, Mercuryo, Banxa or Swapped, and the
address arrives filled in. That needs the wallet's own partner keys: the quote APIs and the signed checkout links
(MoonPay's `signature`, Topper's partner token) are tied to the partner's account.

With a partner account, the checkout can fill in the address itself. Mintseer supports two, switched on from the
proxy:

| Partner | Server variables | Where the keys come from |
|---|---|---|
| MoonPay | `MOONPAY_PUBLISHABLE_KEY`, `MOONPAY_SECRET_KEY` | MoonPay dashboard. The secret signs every link (HMAC-SHA256), as MoonPay requires when the wallet address is filled in ([URL signing](https://dev.moonpay.com/widget/on-ramp/customization/url-signing)). |
| Ramp | `RAMP_HOST_API_KEY` | Ramp dashboard ([configuration](https://docs.ramp.network/configuration)). |

Set them with `npx wrangler secret put MOONPAY_SECRET_KEY` (and the others) on Cloudflare, and as encrypted
variables on the Pages project. With MoonPay set, **Continue to MoonPay** opens a signed checkout with the address
filled in; with Ramp set, **Continue with Ramp** appears for buyers outside Indonesia. Coinbase Onramp would need a CDP secret key and a session
token from its server API for every purchase
([session token](https://docs.cdp.coinbase.com/onramp/coinbase-hosted-onramp/generating-onramp-url)); it is not
wired in.

On Windows, if the native build fails with `ninja: error: mkdir`, install CMake 3.31.6 from the Android SDK
Manager and set `ANDROID_CMAKE_DIR` to its folder before `npx expo prebuild`.

## Shipping an update

1. Raise `expo.version` and `expo.android.versionCode` in `app.json`, build the release APK and publish it as a
   GitHub release with the asset named `Mintseer.apk`.
2. Announce it: edit `worker/src/app-version.ts` (version, versionCode, download URL, notes) and redeploy both
   hosts, or set the same JSON as the `APP_LATEST_JSON` secret on each host without changing code.
3. Every installed copy older than that version code shows the update card on the home screen, and the background
   check sends one notification per new version (at most twice a day). The route `/v1/app/latest` is never cached.

## Project layout

| Path | What is there |
|---|---|
| `src/app/` | Screens and navigation (Expo Router): Scan, Explore, Watch, Wallet, Browser, Settings |
| `src/features/scan/` | The 19 checks (`util/risk-rules.ts`), CoinGecko and Solana data loading, the report UI |
| `src/features/browser/` | In-app browser, site check, the Wallet Standard bridge to Mobile Wallet Adapter |
| `src/features/trade/`, `src/features/portfolio/` | Jupiter swaps with the transaction check, wallet, send and receive |
| `src/features/api/` | Proxy client with two hosts, Solana RPC that picks a host per call and asks the next one after 1.5 seconds |
| `worker/` | Cloudflare Worker proxy (also runs as a Pages Function and a Node server) |
| `ARCHITECTURE.md` | Six diagrams of how the app, the proxy and the data sources fit together |
| `brand/`, `DESIGN.md` | Brand kit and design contract |
| `docs/` | The project website (GitHub Pages) |

## Data and credits

Market, onchain, RWA and news data provided by [CoinGecko](https://www.coingecko.com/en/api). Swap routes by
[Jupiter](https://jup.ag). Mintseer gives information, not financial advice.
