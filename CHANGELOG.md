# Changelog

Every Mintseer release, newest first (dates in UTC). The newest APK is always on the [latest release](https://github.com/kunfahrizalmuha/mintseer/releases/latest), and the code of each version stays under its git tag (for example `v1.3.2`).

## 1.5.4 (2026-12-15)

A phone check of every screen, and the last of the track's five ideas:

- **Portfolio widget.** A new home-screen widget shows the wallet from the Wallet tab: what it is worth, how much it
  moved today, realized and unrealized profit, and the three biggest holdings with their logos. It reads the wallet
  when placed and about every 30 minutes after that, and hides amounts when Hide balances is on. Add it from the new
  **Add a home screen widget** row on the Wallet tab, or from the widget list. Ten widget designs in all.
- **The tour opens by itself only once,** on the first start after install. It used to open on every start until
  "Do not show again" was ticked; that box is gone. The ? button and Settings still open it any time.
- **New tour recordings,** taken from this version: today's home screen, plain commas, wallets made in the app, Add
  money, and a new step for Pay and Get paid (eight steps). The same recordings are in the README and on the website.
- **Only keyboard characters.** Price changes no longer start with a triangle (the + or - sign and the color show the
  direction), minus signs are a plain hyphen, the bullet before each "watch out" line is a drawn dot, and hidden
  balances show `****`.
- **Tiny prices written out in full:** $0.00001914 instead of $0.0 with a small 4 and 1914, in the app and on the
  widgets. Rounding near a cent is fixed too ($0.0099996 shows as $0.01).
- **Banners never cut a sentence.** On small screens or with large text the cards on the Scan home grow to fit their
  text, all to the same height.
- **No more empty grey circles.** A token whose logo is still loading, or never loads, shows its first letter on a
  colored disc.

## 1.5.3 (2026-12-15)

Fixes from an audit of every screen:

- **Prices with cents show both digits.** Get paid and Pay showed $4.5 for a price of 4.50; now it is $4.50. Whole
  prices stay whole ($5), and amounts of 1,000 or more have no cents, as before.
- **Plain commas in short info lines.** About 30 lines (a token's buys and sells, a trader's last trade, a connected
  site, a watched token's risk and score, the widgets) used a raised dot as a separator. They now use commas, which
  read clearly and are read out properly by screen readers. The balance button on Trade now says "tap for max".

## 1.5.2 (2026-12-15)

Add money, laid out like a wallet's deposit screen, still with no sign-up or partner key:

- **Buy with card or Google Pay.** Pick SOL or USDC, type an amount (optional) and tap **Continue to MoonPay**.
  MoonPay's checkout opens in a Chrome Custom Tab inside Mintseer, with the coin, currency and amount from the link,
  and the wallet address is copied so it only needs pasting. Without a partner key MoonPay asks the buyer to sign
  in, and it shows the minimum and the fee itself (its price API needs a key). Custom Tabs, unlike the app's dApp
  browser, support Google Pay. With a MoonPay key on the server the link is signed and the address is filled in.
- **Receive crypto:** the QR code and **Copy my address**.
- **Buy at an exchange:** Indonesia (Pintu, Indodax, Tokocrypto) or other countries (Coinbase, Binance).
- **Correction to 1.5.1:** MoonPay does serve buyers in Indonesia (it is not on MoonPay's list of unsupported
  countries). 1.5.1 said it did not, from a partner-onboarding page; that line is gone. Ramp still lists Indonesia
  as unsupported.

## 1.5.1 (2026-12-15)

Add money without any sign-up or partner key:

- **Indonesia: pay in rupiah.** Binance, Coinbase and OKX are blocked in Indonesia, so **Buy with money** opens
  with an **Indonesia**
  choice: Pintu (bank transfer, QRIS, GoPay, OVO or DANA), Indodax and Tokocrypto, all supervised by OJK. Buy SOL or
  USDC there and send it on the Solana network.
- **Other countries:** MoonPay's public card page, Coinbase and Binance.
- **One tap.** Each button copies the wallet address, then opens the site in the phone's browser (or the exchange's
  own app when it is installed), and the screen says where to paste it. These are public pages: no key, no referral
  code, and Mintseer earns nothing from them.
- The choice starts from the display currency (rupiah) or the phone's time zone, and can be switched.
- When the server holds a MoonPay or Ramp key, **Other countries** still shows the signed checkout with the address
  filled in, as in 1.5.0.

## 1.5.0 (2026-12-15)

Your own wallet, inside Mintseer:

- **Create a wallet.** Wallet tab, **Create a new wallet**: Mintseer makes a Solana wallet on the phone, shows its 12
  recovery words, asks for two of them back, and selects it. There is no limit: make as many as you like, each with
  its own name.
- **Import a wallet.** Wallets screen, **Import**: type 12 or 24 recovery words. The key is derived on the same path
  Phantom, Solflare and Backpack use, so the same words open the same wallet.
- **Key on the phone only.** Recovery words and the key are kept with Expo SecureStore, encrypted with a key held by
  the Android Keystore and excluded from backups. Nothing about them is ever sent anywhere. Every payment, swap,
  send or site request asks for the phone's lock first; a phone without a screen lock gets a plain confirmation and
  a nudge to set one.
- **Recovery words when you need them.** The key button next to a wallet on the Wallets screen shows its words after
  the phone's lock. Screenshots and screen recording are blocked while words are on screen. Removing such a wallet
  asks first.
- **Works everywhere in the app.** Pay, Get paid, Send, Swap and the in-app browser sign with the wallet on the phone,
  and the status lines say to approve with the phone's lock instead of the wallet app.
- **Site requests are previewed.** For a wallet made in Mintseer, a website's transaction is run on Solana without
  sending it, and Mintseer shows what it would do to the wallet's SOL and tokens, with a warning when a token account
  would be handed to someone else. A "message" that is really a transaction is refused. Tested against mainnet
  simulations: a SOL transfer, a USDC transfer, a token account handover and a failing transfer.

Add money:

- **One screen for every way in.** Wallet tab, **Add money** (also a shortcut): step-by-step help to buy SOL or USDC
  in an exchange app and withdraw it on the Solana network, the QR code for another wallet, and card or bank payment.
- **Card and bank through a licensed partner.** The proxy can hold MoonPay or Ramp partner keys; the app then offers
  **Continue with MoonPay / Ramp**, which opens the partner's own checkout in the phone's browser with the wallet
  address filled in (MoonPay links are signed on the server). No partner key is set on the public proxy yet, so the
  screen says card payments are not switched on, and the exchange and wallet ways come first.

Also:

- **Devnet test SOL.** Solana closed its faucet to apps, so **Get 1 devnet SOL for testing** now copies your address
  and opens faucet.solana.com when the faucet refuses.

Tested on the emulator: a wallet created in the app (its address matches the 12 words on the Phantom path), a devnet
transfer signed on the phone, its recovery words shown again after approval, screenshots refused on those screens,
and the wallet-adapter example site connected, signing a message and sending a devnet transaction after the preview.

## 1.4.0 (2026-12-15)

Tap to pay with any token:

- **Get paid.** Type a price in your own currency (any currency CoinGecko prices). Mintseer turns it into USDC at
  CoinGecko's rate, rounded up so the shop is never short, and shows a Solana Pay QR code. It watches the shop's USDC
  account and shows Paid, with the payer and the transaction, when the money lands. A counter QR without an amount
  lets the customer type it; put its link on an NFC sticker and customers pay with a tap.
- **Pay with any token.** Scan a shop's QR code, tap its NFC sticker or open its link. Mintseer lists the tokens you
  hold that can cover the price, leaves out tokens with too little money in their pools, and quotes each one. Jupiter
  swaps exactly enough of the token you pick and the USDC goes straight to the shop in the same transaction, approved
  once in your wallet. Paying in USDC needs no swap and opens the shop's USDC account if it has none.
- **Works with every Solana Pay wallet.** Requests are standard Solana Pay links, so Phantom or Solflare can pay a
  Mintseer shop in USDC, and Mintseer pays other Solana Pay shops (with USDC when they track payments by reference).
- **Safe by default.** Balances, network fees and the shop's account are checked before the wallet opens. Payments
  over 10,000 USDC and USDC accounts frozen by Circle are refused with the reason. The swap is checked to pay the
  shop before you sign.
- **Opens from anywhere.** `solana:` links from the camera, the paste box, other apps and NFC taps open Pay. New Pay
  and Get paid shortcuts, a Tap to pay card on the Wallet tab and a slide on the Scan home.
- **Plainer words.** The Scan home reads "19 checks, one plain answer".

Tested on Solana mainnet: a 0.05 USDC payment made by swapping SOL through the live proxy, delivered to the shop's
USDC account and found by the shop-side watcher.

## 1.3.10 (2026-12-13)

- **Update notice fixed.** 1.3.9 kept offering to update to itself: the app read its version from its bundled config, which still said the 1.3.8 version code. It now reads the installed version from Android, and the build takes its version from one place (`app.json`).

## 1.3.9 (2026-12-13)

- **Fast wallet screens.** Wallet X-ray, the Wallet tab and its history open in one to three seconds instead of ten or more. Each Solana read goes to the host that serves it best, and the next host is asked after 1.5 seconds instead of waiting.
- **Loading you can follow.** Every slow screen shows a card with a spinner, the seconds so far, a bar that fills and each step ticking off, such as transactions read (6 of 15).
- **X-ray fills in as it lands.** Balances show first; recent activity and profit follow. Wallets with hundreds of tokens show the largest 25 first, with Show more.
- **History that names every trade.** Buys, sells and token-to-token swaps are read from the wallet's own balance changes, whatever exchange ran them, with where they ran: Jupiter, DFlow, Meteora DLMM, Raydium, Orca, PumpSwap, Pump.fun and more. Solana's newer transaction format is read too.
- **Plain words for the rest.** Pump.fun fee shares, swaps whose result went to another wallet, bot trades and closed token accounts each get their own line.
- **Spam warnings.** Zero-value transfers (address poisoning) and unrequested NFTs are flagged in the history.
- **Faster token checks.** The trial buy and sell and the copycat search start at once instead of after the rest.

## 1.3.8 (2026-12-13)

Your wallet, live and in plain words:

- **Read live from Solana.** Holdings come straight from the chain, so right after a buy the new token is there and your SOL is lower, and a sold token is gone. Before, they came from a wallet index that trails the chain by minutes.
- **How many, not only how much.** Every holding shows the token amount next to its value, price and 24 hour change. Wallet X-ray shows the same, plus each token's share of the wallet.
- **History that says what happened.** "Bought Punch, 75.03 Punch for 0.0047 SOL, 12 minutes ago", with the token's logo, the amounts and the dollar value. Sold, Swapped, Sent, Received and Failed too, in the Wallet tab and in Wallet X-ray.
- **Always up to date.** A confirmed buy, sell or transfer refreshes every wallet view at once, and Send now waits for Solana to confirm.
- **Fewer "busy" errors.** When Jupiter briefly limits requests, Mintseer and its server retry by themselves.

## 1.3.7 (2026-12-13)

Buying and selling, tested with real swaps on Solana mainnet:

- **Swaps land.** Your wallet app signs once; Mintseer sends the transaction once it is back on screen and retries through its own server, so a short network gap after approving no longer loses the swap.
- **Fresh price at the tap.** The swap is built from a quote fetched the moment you tap, and a new "Price move allowed" choice (1%, 3% or 5%) defaults to 3% for small, fast-moving tokens, so swaps stop failing whenever the price ticks.
- **A success popup.** After Solana confirms a buy or a sell, a popup says what you got, links to Solscan, and offers the next step: see the price chart, open your wallet, or sell (or buy again). A swap that fails when it runs says so in plain words.
- **Where your keys live.** The Wallets screen explains that only your wallet app holds your private key and recovery phrase, how to see them in Phantom, and never to paste them anywhere.

## 1.3.6 (2026-12-13)

Swaps you approve now reach Solana, even on a shaky phone connection:

- Your wallet app (Phantom, Seed Vault) now signs **and sends** a swap or transfer, over its own connection to Solana (Mobile Wallet Adapter's sign and send). Before, Mintseer sent it right as it came back from the wallet, and a network gap at that moment could fail an approved swap with "Could not reach the Solana network".
- For a wallet that only signs, Mintseer waits until it is back on screen and retries the send up to five times. A transaction that already landed counts as sent.
- Quotes and prices stop refreshing while another app is in front, so they no longer turn into "Could not reach the Mintseer server" while you approve in your wallet. A failed refresh keeps the last good quote on screen, and a missing quote has a Try again button.

## 1.3.5 (2026-12-13)

Plainer words, so people new to crypto are not lost:

- Prices read naturally: $0.00007302 instead of the short trader notation, which now appears only for tiny prices and on home screen widgets.
- The shortcut for copy traders is called Traders, and its screen says exactly what Copy does: it opens the same token, you choose the amount, your wallet approves.
- Each network is explained in plain words (Mainnet: real SOL and tokens; Devnet and Testnet: free test SOL with no value).
- Settings shows Developer tools as what they are, and Explore says Market cap in full.

## 1.3.4 (2026-12-13)

Fairer checks for real project tokens:

- When the power to print or freeze a token is held by a program (a program-derived address that only follows that program's own rules, as with SKR staking rewards or liquid staking tokens), the check is now a caution with an explanation instead of a critical fail. A power held by an ordinary wallet still fails.
- The big holders check counts program accounts (staking vaults, trading pools, shared vaults) apart from personal wallets, and judges the personal share.

The real Seeker token (SKR) no longer shows as Risky or Avoid: it now reads Looks OK, with its three cautions explained. JitoSOL and mSOL are fixed the same way. Fake copies and fresh risky tokens are still caught.

## 1.3.3 (2026-12-12)

- The "Seeker verified" badge and the unlimited watchlist now need a wallet you connected in your wallet app. A watch-only address you paste only shows that it holds a Seeker Genesis Token.
- The update card accepts only Mintseer's own release links, with a stricter check.

## 1.3.2 (2026-12-12)

This release fixes wallet and network errors on mainnet.

- Every wallet and network error now reads as a plain sentence that says what to do, in place of codes like "-32603/Error while processing sign request" or "java.util.concurrent.CancellationException".
- Swaps and transfers check your balance, the network fee and Solana's minimum balance before your wallet opens. A swap that cannot work stops with the reason, before you sign anything.
- Connecting and signing happen in one visit to your wallet app, instead of two approvals.
- If your wallet app drops Mintseer's approval, Mintseer asks again and signs in the same visit. If the wallet has switched to another account, it stops and tells you, rather than signing with the wrong one.
- Send and Trade show which wallet signs. Send also shows its balance and has a Max button.
- Connecting a different wallet keeps your current one until the new one is approved.

## 1.3.1 (2026-12-09)

- The how-to tour has seven steps now: two new ones show copy traders and Wallet X-ray, and the watch step shows the widgets with logos and charts.

## 1.3.0 (2026-12-09)

- **Copy traders.** In the Watch tab, follow any wallet or pick one from the busiest traders in today's trending tokens. Mintseer checks in the background and alerts you when a followed wallet buys or sells; filter alerts by size and by buys or sells. Every trade has a Copy button that opens the same swap for your own wallet to approve. Nothing is traded automatically.
- **Wallet X-ray for any wallet.** The X-ray button asks which wallet: one of yours, or any address you paste. The X-ray shows total value, realized and unrealized profit, the share of value in hard-to-sell tokens, holdings with logos, and recent trades. Follow or copy the wallet from there.
- **Richer widgets.** Every token on a widget now has its logo, and where there is room a 24 hour sparkline and the market cap.
- **Two new widgets.** Token chart (a large 24 hour chart with market cap, pool money and risk) and Traders you follow (their latest trades). Nine designs in total.
- New Scan shortcuts: X-ray and Copy.

Signing is unchanged: once a wallet is connected, a swap asks for one approval in your wallet app and nothing else. Mintseer holds no keys.

## 1.2.0 (2026-12-09)

- **How-to tour.** A five-step popup with screen recordings of the app, with Skip, close and "Do not show again". Reopen it from the ? button on Scan or from Settings.
- **No wallet yet?** Connecting on a phone without a wallet app opens a guide to install Phantom, Solflare or Backpack and create a wallet in three steps.
- **Alerts per token.** Edit alerts on any watched token: price targets, market cap targets, a move alert of 5 to 50% (up, down or both), regular price updates from every 15 minutes to daily, and mute.
- **Five new widgets.** Token strip, biggest movers, token grid, risk check and ticker join the watchlist and one-token widgets. Add widget now opens a picker.
- **Shortcuts you choose.** Add or remove any of 17 round shortcuts on the Scan home (News, Stocks, Top, New, Swap, Send, Receive and more). Try one shows a new mix of tokens each time, with a Shuffle button.
- **Token report jump buttons.** Chart, Market, Trades, Checks, Holders, Pools and Links scroll straight to that part.
- **Links.** Websites ask once whether to open in the Mintseer browser (always a new tab) or the phone's browser; change it in Settings. Social links open their own app.
- **Connected apps** shows which wallet each site is connected with, opens the site on tap, and can disconnect one or all.
- **Browser.** Warns when the phone's Android System WebView is too old to draw modern dApps correctly, with a button to update it.
- Settings: Manage wallets opens inside Settings, and every row now does something.

## 1.1.1 (2026-12-07)

- **Use Solana dApps inside Mintseer.** Jupiter, Raydium and other Wallet Standard dApps list a "Mintseer" wallet. Pick it and your wallet app (Seed Vault on Seeker, Phantom or Solflare) opens to approve. Wallet buttons that would open a download page now offer the wallet app instead.
- **Buy, sell and send on any network.** When the phone cannot reach the public Solana servers, requests go through the Mintseer proxy.
- **Safer transactions.** Swaps are checked before your wallet opens (you pay the fee, you are the only signer, only Jupiter and standard Solana programs). Send accepts a wallet address only, refuses token addresses, and shows the full address to confirm.
- **Safer browsing.** Sites with letters from other alphabets get a warning, pages must ask before opening other apps, and a site's own Disconnect really disconnects.
- Intro banners on the Scan home, the wallet address centered under the balance, and fixes for the Scan tab and for permission buttons that stopped asking.
- App data is no longer included in Android cloud backups, and the update button only opens this repository's releases.
