# Mintseer design contract

Every UI value in the app comes from this file and `brand/BRAND.md`. Change the files first, then the code.
Direction chosen by the owner: **Pocket wallet** (familiar wallet-app layout, with the safety check layered in).

## Subject and scene

Mintseer checks a Solana token before you buy it, the way an assayer tests a coin before anyone trusts it.
The user just got a token address from a group chat, a QR code or a link, holds the phone in one hand and has
about 30 seconds to decide. Many users are new to crypto and already use a wallet app such as Phantom or Solflare.

- Mode: **Operate** on native (precision, restraint, familiar controls), shaped like the wallet apps users know.
- Should feel: calm, friendly, trustworthy. Must not feel: casino, hype, hacker terminal, neon.
- The one decision every scan screen serves: **buy it, be careful, or walk away.**
- Thesis: a wallet-shaped safety app. The category default it refuses: dense neon trading dashboards.

## Theme

- System theme by default; dark is the main scene (night, Seeker). Light is composed separately, not inverted.
- Tokens live in `src/global.css` (HeroUI variables plus `brand`, `pass`, `caution`, `fail`). Screens use
  `bg-background`, `bg-surface`, `bg-surface-secondary`, `text-foreground`, `text-muted`, `text-brand`,
  `bg-accent` / `text-accent-foreground` (primary pill), `border-border`. No raw neutral or sky classes.

## Color roles

| Role | Dark | Light | Use |
|---|---|---|---|
| Canvas | `#0B0C0F` ink | `#FFFFFF` paper | Screen background |
| Card | `#15171C` ink 900 | `#F2F3F5` mist | Grouped content, inputs, round icon buttons |
| Raised | `#1E2127` ink 850 | `#ECEEF1` | Secondary buttons, controls inside cards |
| Text | `#F4F5F7` fog | `#0B0C0F` ink | Primary text |
| Muted | `#9BA1AC` slate | `#5B6270` graphite | Secondary text, labels |
| Primary pill | fog on ink | ink on paper | The one primary action per screen |
| Brand | `#3D8BFF` seer azure | `#2563EB` deep azure | Logo, links, focus, active tab, selection |
| Pass / Caution / Fail | `#34D399` / `#FBBF24` / `#F87171` | `#047857` / `#B45309` / `#B91C1C` | Check results only |

- Status is never shown by color alone: every status pairs color with an icon and a word.
- No gradients, glow, glass or purple. Risk level panels use the status color at 10 to 15% opacity.

## Type

- **Onest** (400, 500, 600, 700), registered natively as the `Onest` family; screens import `Text` and
  `TextInput` from `src/features/shell/ui/text.tsx`. Platform monospace only for addresses.
- Scale (1.2): 12 caption, 14 small, 16 body, 20 section title, 28 screen hero, 44 balance figure.
- Display figures: Onest 700, letter spacing -1, tabular numerals. Every number uses tabular numerals.
- Prices: compact zeros for tiny prices (`$0.0₅1876`), units always shown, signs explicit (`+2.1%`, `−0.8%`).
- Addresses: middle truncation, 4 + 4 characters, with a copy action.

## Space, shape, elevation

- 4px spacing scale: 4, 8, 12, 16, 20, 24, 32. Screen padding 16 to 20. Section gap 24 to 28.
- Radius: 24 for cards and lists (`rounded-3xl`), 16 for inputs inside forms, full for buttons, search fields,
  chips, segmented controls and round icon buttons. Tags 6.
- Flat tonal surfaces: cards are a step lighter than the canvas, no borders around cards. Hairline dividers
  between rows. Shadows only on sheets and menus.
- Round actions: 56 dp circles on `bg-surface` with a 24 dp icon and a label under it (Receive, Send, Swap).
- Touch targets at least 48 dp.

## Motion

- 150 to 300 ms, ease-out. Lists and sections settle in with a short stagger; buttons dip to 97% while pressed.
- Loading uses skeletons that mirror the final layout, never a blank screen.
- Reduced motion: entering animations are skipped by Reanimated.

## Signature detail: the assay ring

A token checked on this phone wears its checks as a ring of segments around its logo (heaviest first, clockwise
from the top; pass, caution, fail, no data). It appears wherever that token's logo appears. Inside the report,
the same checks also show as the assay strip under the verdict. These are the only decorative elements.

## Copy

- Full English, plain words, no em dashes, no hype. Each check is a sentence that says what was found.
- Buttons are verb plus object: "Check token", "Paste address", "Add widget to home screen".
- Errors say what failed and what to do next.
- Data from CoinGecko is attributed wherever it is shown.

## Website (docs/, GitHub Pages)

- Mode: **Persuade**, one page. It sends visitors to the APK, the source and the security facts.
- Same tokens as the app, dark only (the page should look like the phone it leads to). Onest 400, 600 and 700 are
  self-hosted as WOFF2 subsets in `docs/fonts`; no third-party requests.
- Type: 17 px body at 1.6, display 40 to 72 px with -0.035em tracking, section titles 28 to 39 px.
- Layout: split hero (copy left, the real report screen right), no centered template, no icon-card rows. Real
  screenshots only, captured from the app and stored in `docs/screens`.
- Signature: the assay ring of a real check (JUP), drawn as static SVG beside the 19 checks it encodes. Its segments
  fade in once, in order; that is the page's only motion, and it is skipped with reduced motion.
- Green appears only as the pass status color, never as decoration.
- Written for people new to crypto first, judges second: five menu items (How it works, Features, Safety, FAQ,
  GitHub), "Download for Android" rather than "APK", the four verdict words explained with colour, shape and word,
  an FAQ of the questions people ask before installing, and install steps that explain Android's "allow from this
  source" prompt. Developer detail (signing fingerprint, build from source) sits in folded sections.
- Phones: no horizontal scroll at 320 px (grid children use `min-width: 0`, code scrolls inside its box), and the six
  recordings become one swipe row with the next card peeking in.
