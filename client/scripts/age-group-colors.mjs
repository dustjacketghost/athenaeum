// Fork. Writes src/assets/theme/age-group-colors.css: four age group colours for every colour theme,
// taken from the theme's own hues. Run after adding or changing a theme in color-themes.css:
//   pnpm --filter client colors:age-groups
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as prettier from 'prettier'

const here = dirname(fileURLToPath(import.meta.url))
const source = resolve(here, '../src/assets/theme/color-themes.css')
const target = resolve(here, '../src/assets/theme/age-group-colors.css')

/** Hues closer than this read as the same colour on a small badge. */
const OMBRE_SEPARATION = 25
const SOLID_SEPARATION = 35

export function parseThemes(css) {
  const themes = new Map()
  for (const match of css.matchAll(/^\[data-color-theme='([a-z0-9-]+)'\] \{([\s\S]*?)^\}/gm)) {
    const values = {}
    for (const [, key, value] of match[2].matchAll(/--ct-([a-z0-9-]+):\s*([0-9.]+);/g)) values[key] = Number(value)
    themes.set(match[1], values)
  }
  return themes
}

function hueDistance(a, b) {
  return Math.abs(((((b - a + 180) % 360) + 360) % 360) - 180)
}

function hueMix(a, b, t = 0.5) {
  const d = ((((b - a + 180) % 360) + 360) % 360) - 180
  return (((a + d * t) % 360) + 360) % 360
}

/** The first hues far enough apart, easing the spacing until four are found. */
function pickFour(candidates, separation) {
  for (let gap = separation; gap >= 0; gap -= 5) {
    const picked = []
    for (const hue of candidates) {
      if (picked.every((other) => hueDistance(hue, other) >= gap)) picked.push(hue)
      if (picked.length === 4) return picked
    }
  }
  return [...candidates, ...candidates].slice(0, 4)
}

/**
 * Each age group's start and end hue, youngest first. Ombre themes walk their own fade, each badge
 * blending a little toward the next; solid themes take four of their colours, flat.
 */
export function ageGroupHues(theme) {
  if (theme['ombre-1-h'] !== undefined) {
    const [o1, o2, o3] = [theme['ombre-1-h'], theme['ombre-2-h'], theme['ombre-3-h']]
    const picked = pickFour(
      [o3, hueMix(o3, o1), o1, o2, hueMix(o1, o2), hueMix(o2, o3), theme['primary-2-h'], theme['icon-h'], theme['link-h'], theme['done-h']],
      OMBRE_SEPARATION,
    )
    return picked.map((hue, i) => [hue, i < 3 ? hueMix(hue, picked[i + 1], 0.35) : hue])
  }
  const picked = pickFour(
    [theme['primary-h'], theme['primary-2-h'], theme['icon-h'], theme['link-h'], theme['progress-h'], theme['wait-h'], theme['done-h']],
    SOLID_SEPARATION,
  )
  return picked.map((hue) => [hue, hue])
}

const round = (hue) => Math.round(hue)

export function buildCss(themes) {
  const lines = [
    '/* Fork. Made by scripts/age-group-colors.mjs from color-themes.css: do not edit by hand. */',
    '',
    '/* Without a colour theme: four steady colours. Lightness steps down as the reader gets older. */',
    ':root {',
    '  --age-c: 0.14;',
    '  --age-h0: 150; --age-h0b: 150;',
    '  --age-h1: 235; --age-h1b: 235;',
    '  --age-h2: 300; --age-h2b: 300;',
    '  --age-h3: 25; --age-h3b: 25;',
    '  --age-l0: 0.56; --age-l1: 0.51; --age-l2: 0.46; --age-l3: 0.41;',
    '  --age-ink: oklch(1 0 0);',
    '}',
    '.dark {',
    '  --age-l0: 0.88; --age-l1: 0.82; --age-l2: 0.76; --age-l3: 0.7;',
    '  --age-ink: oklch(0.2 0.02 300);',
    '}',
    '',
  ]
  for (const [name, theme] of themes) {
    const hues = ageGroupHues(theme)
    lines.push(`[data-color-theme='${name}'] {`)
    lines.push(`  --age-c: ${theme['primary-c']};`)
    hues.forEach(([from, to], i) => lines.push(`  --age-h${i}: ${round(from)}; --age-h${i}b: ${round(to)};`))
    lines.push('}')
  }
  lines.push('')
  for (let i = 0; i < 4; i++) {
    lines.push(
      `.age-tint-${i} { background-image: linear-gradient(90deg, oklch(var(--age-l${i}) var(--age-c) var(--age-h${i})), oklch(calc(var(--age-l${i}) - 0.04) var(--age-c) var(--age-h${i}b))); }`,
    )
  }
  lines.push('')
  return lines.join('\n')
}

/** The finished file, laid out by Prettier so `format:check` leaves it alone. */
export async function buildFile(themesCss) {
  const options = (await prettier.resolveConfig(target)) ?? {}
  return prettier.format(buildCss(parseThemes(themesCss)), { ...options, filepath: target })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(target, await buildFile(readFileSync(source, 'utf8')))
}
