// Builds every Mintseer brand asset from one mark definition: SVG sources, app icons, splash, brand sheet.
// Usage (from the repo root): npm i --no-save @resvg/resvg-js@2 && node brand/build-brand.mjs
// Writes every SVG and PNG in brand/ and the launcher icons in assets/images/.
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'

const APP = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '')
const FONT_DIR = `${APP}/assets/fonts/onest`
const FONTS = ['400Regular', '500Medium', '600SemiBold', '700Bold'].map((w) => `${FONT_DIR}/Onest_${w}.ttf`)

export const COLORS = {
  ink950: '#0B0C0F',
  ink900: '#15171C',
  ink850: '#1E2127',
  ink800: '#2A2E36',
  fog: '#F4F5F7',
  slate: '#9BA1AC',
  azure: '#3D8BFF',
  azureDeep: '#2563EB',
  paper: '#FFFFFF',
  mist: '#F2F3F5',
  line: '#E4E6EA',
  graphite: '#5B6270',
  pass: '#34D399',
  caution: '#FBBF24',
  fail: '#F87171',
}

// The mark: an upper lid over an iris made of 12 segments (the assay ring) and a pupil. Drawn in a 1024 box,
// visually centred on (512, 511).
function mark({ lid, iris, pupil, scale = 1 }) {
  const t = `translate(512 511) scale(${scale}) translate(-512 -511) translate(0 -46)`
  return `<g transform="${t}">
    <path d="M206 548 C 312 330, 712 330, 818 548" fill="none" stroke="${lid}" stroke-width="62" stroke-linecap="round"/>
    <circle cx="512" cy="600" r="132" fill="none" stroke="${iris}" stroke-width="58" stroke-dasharray="48 21.1" transform="rotate(-90 512 600)"/>
    <circle cx="512" cy="600" r="50" fill="${pupil}"/>
  </g>`
}

const svg = (w, h, body, viewBox = `0 0 ${w} ${h}`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${viewBox}">${body}</svg>`

function png(svgText, out, width) {
  const r = new Resvg(svgText, {
    fitTo: { mode: 'width', value: width },
    font: { defaultFontFamily: 'Onest', fontFiles: FONTS, loadSystemFonts: false },
  })
  writeFileSync(out, r.render().asPng())
  console.log('png', out)
}

function file(out, text) {
  writeFileSync(out, text)
  console.log('svg', out)
}

mkdirSync(`${APP}/brand/logo`, { recursive: true })
mkdirSync(`${APP}/brand/icon`, { recursive: true })

const C = COLORS
const onDark = { iris: C.azure, lid: C.fog, pupil: C.fog }
const onLight = { iris: C.azureDeep, lid: C.ink950, pupil: C.ink950 }
const TIGHT = '160 290 704 440'

// ---------- Logo sources ----------
file(`${APP}/brand/logo/mintseer-mark.svg`, svg(704, 440, mark(onDark), TIGHT))
file(`${APP}/brand/logo/mintseer-mark-light.svg`, svg(704, 440, mark(onLight), TIGHT))
file(
  `${APP}/brand/logo/mintseer-mark-mono.svg`,
  svg(704, 440, mark({ iris: '#FFFFFF', lid: '#FFFFFF', pupil: '#FFFFFF' }), TIGHT),
)
const tile = (s = 1) => `<rect width="1024" height="1024" rx="228" fill="${C.ink950}"/>${mark({ ...onDark, scale: s })}`
file(`${APP}/brand/logo/mintseer-app-icon.svg`, svg(1024, 1024, tile(0.86)))

function lockup(theme) {
  const dark = theme === 'dark'
  const colors = dark ? onDark : onLight
  // Mark scaled into a 220px tall slot on the left, wordmark to the right.
  return svg(
    1200,
    300,
    `<rect width="1200" height="300" fill="${dark ? C.ink950 : C.paper}"/>
     <g transform="translate(40 40) scale(0.3125) translate(-160 -290)">${mark(colors)}</g>
     <text x="300" y="186" font-family="Onest" font-weight="600" font-size="128" letter-spacing="-3" fill="${dark ? C.fog : C.ink950}">mintseer</text>`,
  )
}
file(`${APP}/brand/logo/mintseer-lockup-dark.svg`, lockup('dark'))
file(`${APP}/brand/logo/mintseer-lockup-light.svg`, lockup('light'))
png(lockup('dark'), `${APP}/brand/logo/mintseer-lockup-dark.png`, 1200)
png(lockup('light'), `${APP}/brand/logo/mintseer-lockup-light.png`, 1200)
png(svg(704, 440, mark(onDark), TIGHT), `${APP}/brand/logo/mintseer-mark.png`, 704)

// ---------- App icons ----------
// Legacy launcher icon: full-bleed square, the launcher applies its own mask.
png(svg(1024, 1024, `<rect width="1024" height="1024" fill="${C.ink950}"/>${mark({ ...onDark, scale: 0.8 })}`), `${APP}/assets/images/icon.png`, 1024)
// Adaptive icon: transparent foreground, mark kept inside the 66% safe circle.
png(svg(1024, 1024, mark({ ...onDark, scale: 0.74 })), `${APP}/assets/images/android-icon-foreground.png`, 1024)
png(svg(1024, 1024, mark({ iris: '#FFFFFF', lid: '#FFFFFF', pupil: '#FFFFFF', scale: 0.74 })), `${APP}/assets/images/android-icon-monochrome.png`, 1024)
png(svg(512, 512, `<rect width="512" height="512" fill="${C.ink950}"/>`), `${APP}/assets/images/android-icon-background.png`, 512)
// Splash: the mark alone on the ink background (set in app.json).
png(svg(1024, 1024, mark({ ...onDark, scale: 0.96 })), `${APP}/assets/images/splash-icon.png`, 512)
png(svg(1024, 1024, tile(0.86)), `${APP}/assets/images/favicon.png`, 48)
png(svg(1024, 1024, tile(0.86)), `${APP}/brand/icon/mintseer-icon-512.png`, 512)

// ---------- Brand sheet ----------
const swatch = (x, y, hex, name, role, textOn) => `
  <rect x="${x}" y="${y}" width="200" height="132" rx="20" fill="${hex}" stroke="${C.ink800}" stroke-width="2"/>
  <text x="${x + 18}" y="${y + 44}" font-family="Onest" font-weight="600" font-size="22" fill="${textOn}">${name}</text>
  <text x="${x + 18}" y="${y + 76}" font-family="Onest" font-size="18" fill="${textOn}" opacity="0.8">${hex}</text>
  <text x="${x + 18}" y="${y + 112}" font-family="Onest" font-size="16" fill="${textOn}" opacity="0.7">${role}</text>`

const ringSeal = (cx, cy, statuses) => {
  const r = 46
  const n = statuses.length
  const circ = 2 * Math.PI * r
  const seg = circ / n
  return statuses
    .map((s, i) => {
      const color = { caution: C.caution, fail: C.fail, none: C.ink800, pass: C.pass }[s]
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="8" stroke-dasharray="${seg - 3} ${circ - seg + 3}" stroke-dashoffset="${-i * seg}" transform="rotate(-90 ${cx} ${cy})"/>`
    })
    .join('')
}

const sheet = svg(
  1600,
  1240,
  `<rect width="1600" height="1240" fill="${C.ink950}"/>
  <text x="80" y="110" font-family="Onest" font-weight="700" font-size="56" letter-spacing="-1.5" fill="${C.fog}">Mintseer brand kit</text>
  <text x="80" y="156" font-family="Onest" font-size="24" fill="${C.slate}">See a token clearly before you buy it.</text>

  <rect x="80" y="210" width="700" height="360" rx="32" fill="${C.ink900}"/>
  <g transform="translate(120 270) scale(0.42) translate(-160 -290)">${mark(onDark)}</g>
  <text x="440" y="400" font-family="Onest" font-weight="600" font-size="74" letter-spacing="-2" fill="${C.fog}">mintseer</text>
  <text x="120" y="530" font-family="Onest" font-size="20" fill="${C.slate}">Primary lockup on ink. Clear space: the pupil's width on every side.</text>

  <rect x="820" y="210" width="700" height="360" rx="32" fill="${C.paper}"/>
  <g transform="translate(860 270) scale(0.42) translate(-160 -290)">${mark(onLight)}</g>
  <text x="1180" y="400" font-family="Onest" font-weight="600" font-size="74" letter-spacing="-2" fill="${C.ink950}">mintseer</text>
  <text x="860" y="530" font-family="Onest" font-size="20" fill="${C.graphite}">On light surfaces the mark switches to ink and deep azure.</text>

  <text x="80" y="640" font-family="Onest" font-weight="600" font-size="26" fill="${C.fog}">App icon</text>
  <rect x="80" y="660" width="500" height="200" rx="28" fill="${C.ink850}"/>
  <g transform="translate(110 678) scale(0.16)">${tile(0.86)}</g>
  <g transform="translate(300 700) scale(0.11)">${tile(0.86)}</g>
  <g transform="translate(450 724) scale(0.0625)">${tile(0.86)}</g>

  <text x="620" y="640" font-family="Onest" font-weight="600" font-size="26" fill="${C.fog}">Signature: the assay ring</text>
  ${ringSeal(680, 740, ['pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'caution', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass'])}
  <circle cx="680" cy="740" r="34" fill="${C.ink850}"/>
  <text x="680" y="748" text-anchor="middle" font-family="Onest" font-weight="700" font-size="22" fill="${C.fog}">B</text>
  ${ringSeal(820, 740, ['pass', 'fail', 'pass', 'fail', 'caution', 'pass', 'fail', 'none', 'fail', 'pass', 'caution', 'pass', 'fail', 'pass', 'caution', 'fail', 'pass', 'none', 'fail'])}
  <circle cx="820" cy="740" r="34" fill="${C.ink850}"/>
  <text x="820" y="748" text-anchor="middle" font-family="Onest" font-weight="700" font-size="22" fill="${C.fog}">S</text>
  <text x="900" y="722" font-family="Onest" font-size="20" fill="${C.slate}">Every checked token wears its 19 checks</text>
  <text x="900" y="750" font-family="Onest" font-size="20" fill="${C.slate}">as a ring around its logo: green passed,</text>
  <text x="900" y="778" font-family="Onest" font-size="20" fill="${C.slate}">amber caution, red failed, grey no data.</text>

  <text x="80" y="890" font-family="Onest" font-weight="600" font-size="26" fill="${C.fog}">Colour</text>
  ${swatch(80, 910, C.ink950, 'Ink', 'Canvas', C.fog)}
  ${swatch(296, 910, C.ink900, 'Ink 900', 'Cards', C.fog)}
  ${swatch(512, 910, C.fog, 'Fog', 'Text, primary pill', C.ink950)}
  ${swatch(728, 910, C.azure, 'Seer azure', 'Brand, links, focus', C.ink950)}
  ${swatch(944, 910, C.pass, 'Pass', 'Check passed', C.ink950)}
  ${swatch(1160, 910, C.caution, 'Caution', 'Be careful', C.ink950)}
  ${swatch(1376, 910, C.fail, 'Fail', 'Check failed', C.ink950)}

  <text x="80" y="1120" font-family="Onest" font-weight="700" font-size="44" letter-spacing="-1" fill="${C.fog}">Onest 700  $1,284.20</text>
  <text x="620" y="1120" font-family="Onest" font-weight="600" font-size="30" fill="${C.fog}">Onest 600 titles</text>
  <text x="960" y="1120" font-family="Onest" font-size="24" fill="${C.slate}">Onest 400 body, plain words.</text>
  <text x="80" y="1180" font-family="Onest" font-size="18" fill="${C.slate}">Type: Onest (SIL Open Font License). Numbers use tabular figures. Addresses use the system monospace.</text>`,
)
file(`${APP}/brand/brand-sheet.svg`, sheet)
png(sheet, `${APP}/brand/brand-sheet.png`, 1600)
