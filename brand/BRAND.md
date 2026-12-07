# Mintseer brand kit

See a token clearly before you buy it.

![Brand sheet](brand-sheet.png)

## The mark

An upper lid over an iris made of 12 segments. The lid is the "seer". The segmented iris is the assay ring: the checks Mintseer runs on every token, curled into a circle. It also reads as the reeded edge of a coin under a loupe.

| File | Use |
|---|---|
| `logo/mintseer-mark.svg` | Mark on dark backgrounds (fog lid, azure iris) |
| `logo/mintseer-mark-light.svg` | Mark on light backgrounds (ink lid, deep azure iris) |
| `logo/mintseer-mark-mono.svg` | One color, for stamps, watermarks and Android themed icons |
| `logo/mintseer-lockup-dark.svg` / `.png` | Mark and wordmark on ink |
| `logo/mintseer-lockup-light.svg` / `.png` | Mark and wordmark on paper |
| `logo/mintseer-app-icon.svg` | App icon master (ink tile) |
| `icon/mintseer-icon-512.png` | Store listing icon |

The Android launcher icons in `assets/images/` (`icon.png`, `android-icon-foreground.png`, `android-icon-monochrome.png`, `splash-icon.png`) come from the same source.

### Rules

- Clear space: the width of the pupil on every side.
- Minimum size: 20 px tall for the mark, 16 px for the wordmark.
- The wordmark is always lowercase: `mintseer`. In sentences the name is written "Mintseer".
- Do not recolor the iris with status colors, rotate the mark, add effects, or put it on busy photos.
- Do not redraw the segments. There are always 12, starting at the top.

## Color

Dark is the main mode. Light mode is composed separately, not inverted.

| Role | Dark | Light |
|---|---|---|
| Canvas | Ink `#0B0C0F` | Paper `#FFFFFF` |
| Cards | Ink 900 `#15171C` | Mist `#F2F3F5` |
| Raised (inputs, sheets) | Ink 850 `#1E2127` | `#ECEEF1` |
| Hairline | Ink 800 `#2A2E36` | Line `#E4E6EA` |
| Text | Fog `#F4F5F7` | Ink `#0B0C0F` |
| Muted text | Slate `#9BA1AC` | Graphite `#5B6270` |
| Primary pill (one per screen) | Fog pill, ink label | Ink pill, white label |
| Brand, links, focus, active tab | Seer azure `#3D8BFF` | Deep azure `#2563EB` |
| Check passed | `#34D399` | `#047857` |
| Caution | `#FBBF24` | `#B45309` |
| Check failed | `#F87171` | `#B91C1C` |

Status colors only ever mean the result of a check. They are never decoration, and they always come with a word or an icon, never color alone.

## Type

- **Onest** (SIL Open Font License), weights 400, 500, 600 and 700. Bundled in `assets/fonts/onest/`.
- Display numbers (balances, prices): Onest 700, tight tracking, tabular figures.
- Titles: Onest 600. Body: Onest 400, 16 sp.
- Token and wallet addresses: the system monospace, shortened in the middle (`SKRb…ZhW3`).

## Signature: the assay ring

Every token checked on the phone wears its checks as a ring of segments around its logo: green passed, amber caution, red failed, grey no data. The heaviest check comes first, clockwise from the top. The ring appears wherever that token's logo appears: the report, recent checks, Explore, Watch and the wallet. It is the only decorative element in the product; everything around it stays quiet.

## Voice

Plain words for people who are new to crypto. Say what was found and what it means for their money: "Someone can still create more SKR, which can make yours worth less." No jargon without an explanation, no hype, no em dashes.

## Rebuilding the assets

The mark is defined once in `brand/build-brand.mjs`. From the repo root run `npm i --no-save @resvg/resvg-js@2 && node brand/build-brand.mjs` to regenerate every SVG and PNG in `brand/` and the launcher icons in `assets/images/`.
