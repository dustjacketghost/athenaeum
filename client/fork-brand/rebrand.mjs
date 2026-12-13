#!/usr/bin/env node
// Fork-only: shows the app as "Athenaeum" with Hads' temple logo instead of BookOrbit's name and
// logo. It runs on the build's copy of client/ just before `vite build` (see the Dockerfile), so
// the source files keep matching upstream and the twice-weekly upstream merges never conflict
// with the rename.
//
// Every edit must find what it looks for. When an upstream change moves or rewords one of them,
// fork-brand/rebrand.spec.ts fails on the PR that brings the change in, before it can break a
// build.

import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const NEW_NAME = 'Athenaeum'
const OLD_NAME = 'BookOrbit'
const SIDEBAR_LOGO_SRC = '/athenaeum-sidebar-logo.png'

// Phrases that name something real outside this server, so they keep upstream's name.
const KEEP_PHRASES = [
  'BookOrbit Guides',
  'official BookOrbit',
  'BookOrbit KOReader plugin',
  'BookOrbit plugin',
  'BookOrbit menu',
  'bookorbit.koplugin',
]

// Messages about the upstream project itself, and the attribution its license requires.
const KEEP_KEYS = new Set([
  'components.appHeader.githubStar.title',
  'components.appHeader.githubStar.body',
  'components.appHeader.githubStar.cta',
  'components.sidebar.support',
  'components.sidebar.supportAria',
  'components.legalNotices.description',
  'components.legalNotices.poweredBy',
  'components.legalNotices.originalDevelopment',
  'components.legalNotices.contributors',
])

const MODIFIED_NOTICE_KEY = 'components.legalNotices.originalDevelopment'

/** Swaps the name in one message, leaving the phrases in KEEP_PHRASES alone. */
export function renameText(text) {
  const held = []
  let out = text
  for (const phrase of KEEP_PHRASES) {
    out = out.split(phrase).join(`\u0000${held.push(phrase) - 1}\u0000`)
  }
  out = out.split(OLD_NAME).join(NEW_NAME)
  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => held[Number(i)])
}

/** Renames every message in one locale catalog. Keys are never changed. */
export function renameCatalog(catalog, modifiedOn) {
  const walk = (node, path) => {
    if (typeof node === 'string') {
      if (path === MODIFIED_NOTICE_KEY && modifiedOn) {
        // ADDITIONAL_TERMS.md section 3 asks a modified version to say so, with a date.
        return `${node} This is a modified version of BookOrbit (modified ${modifiedOn}) and is not an official BookOrbit release.`
      }
      return KEEP_KEYS.has(path) ? node : renameText(node)
    }
    if (Array.isArray(node)) return node.map((item, i) => walk(item, `${path}.${i}`))
    if (node && typeof node === 'object') {
      return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, walk(value, path ? `${path}.${key}` : key)]))
    }
    return node
  }
  return walk(catalog, '')
}

const SIDEBAR_LOGO = /<div\s+class="[^"]*\bbg-primary\b[^"]*"\s+aria-hidden="true"\s*>\s*<Orbit\b[^>]*\/>\s*<\/div>/
const SPLIT_WORDMARK = /Book<span class="text-primary"> Orbit<\/span>/
// The sidebar name is set like the Android app's: light spaced capitals in Roboto (fork-brand.css).
const SIDEBAR_WORDMARK = /<span class="([^"]*)\bfont-serif\b([^"]*)">\s*Book<span class="text-primary"> Orbit<\/span>/

/** Source edits outside the locale catalogs. Each `find` must match. */
export const SOURCE_EDITS = [
  { file: 'index.html', find: /<title>BookOrbit<\/title>/, replace: `<title>${NEW_NAME}</title>` },
  { file: 'index.html', find: /<\/head>/, replace: '  <link rel="stylesheet" href="/fork-brand.css" />\n  </head>' },
  {
    file: 'index.html',
    find: /<meta name="apple-mobile-web-app-title" content="BookOrbit" \/>/,
    replace: `<meta name="apple-mobile-web-app-title" content="${NEW_NAME}" />`,
  },
  { file: 'vite.config.ts', find: /name: 'BookOrbit',/, replace: `name: '${NEW_NAME}',` },
  { file: 'vite.config.ts', find: /short_name: 'BookOrbit',/, replace: `short_name: '${NEW_NAME}',` },
  { file: 'src/lib/page-title.ts', find: /APP_TITLE = 'BookOrbit'/, replace: `APP_TITLE = '${NEW_NAME}'` },
  { file: 'src/features/tts/composables/useTtsMediaSession.ts', find: /album: 'BookOrbit'/, replace: `album: '${NEW_NAME}'` },
  {
    file: 'src/components/AppSidebar.vue',
    find: SIDEBAR_LOGO,
    replace: `<img src="${SIDEBAR_LOGO_SRC}" alt="" aria-hidden="true" class="h-9 w-9 shrink-0 object-contain" />`,
  },
  {
    file: 'src/components/AppSidebar.vue',
    find: SIDEBAR_WORDMARK,
    replace: `<span class="$1athenaeum-wordmark athenaeum-wordmark-sidebar$2">${NEW_NAME}`,
  },
  {
    file: 'src/features/auth/components/AuthPlate.vue',
    find: SPLIT_WORDMARK,
    replace: `<span class="athenaeum-wordmark athenaeum-wordmark-sign-in">${NEW_NAME}</span>`,
  },
  {
    file: 'src/features/auth/components/AuthPlate.vue',
    find: /<AuthEndpaper :pattern="endpaper" class="/,
    replace: '<AuthEndpaper :pattern="endpaper" class="athenaeum-backdrop ',
  },
  {
    // The picture replaces the patterns, so their picker would change nothing.
    file: 'src/features/auth/components/AuthAppearanceToolbar.vue',
    find: /<button type="button" class="auth-appearance-button" :aria-label="t\('auth\.endpaper\.change'\)"/,
    replace: `<button type="button" class="auth-appearance-button" style="display: none" :aria-label="t('auth.endpaper.change')"`,
  },
]

/** The icon files in fork-brand/public, copied over client/public. */
export const BRAND_ASSETS = [
  'athenaeum-sidebar-logo.png',
  'favicon.ico',
  'pwa-icon-source.svg',
  'apple-touch-icon-180x180.png',
  'pwa-64x64.png',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'maskable-icon-512x512.png',
  'fork-brand.css',
  'athenaeum-sign-in.webp',
  'fonts/roboto-latin.woff2',
  'fonts/OFL.txt',
]

/**
 * Applies the rename to a client folder. With `write: false` nothing is changed and the result
 * only lists what could not be applied, which is what the test checks.
 */
export function rebrand(clientDir, { write = true, modifiedOn } = {}) {
  const problems = []
  const files = new Map()
  const read = (file) => {
    if (!files.has(file)) files.set(file, readFileSync(join(clientDir, file), 'utf8'))
    return files.get(file)
  }

  for (const edit of SOURCE_EDITS) {
    const text = read(edit.file)
    if (!edit.find.test(text)) {
      problems.push(`${edit.file}: could not find ${edit.find}`)
      continue
    }
    files.set(edit.file, text.replace(edit.find, edit.replace))
  }

  const localeDir = join(clientDir, 'src/locales')
  for (const name of readdirSync(localeDir).filter((f) => f.endsWith('.json'))) {
    const file = `src/locales/${name}`
    const catalog = JSON.parse(read(file))
    if (name === 'en.json' && !JSON.stringify(catalog).includes(OLD_NAME)) problems.push(`${file}: no ${OLD_NAME} to rename`)
    files.set(file, `${JSON.stringify(renameCatalog(catalog, name === 'en.json' ? modifiedOn : undefined), null, 2)}\n`)
  }

  const brandDir = join(dirname(fileURLToPath(import.meta.url)), 'public')
  for (const asset of BRAND_ASSETS) {
    try {
      readFileSync(join(brandDir, asset))
    } catch {
      problems.push(`fork-brand/public/${asset} is missing`)
    }
  }

  if (write && problems.length === 0) {
    for (const [file, text] of files) writeFileSync(join(clientDir, file), text)
    for (const asset of BRAND_ASSETS) {
      const target = join(clientDir, 'public', asset)
      mkdirSync(dirname(target), { recursive: true })
      copyFileSync(join(brandDir, asset), target)
    }
  }
  return { problems, files }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const clientDir = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..'))
  const modifiedOn = new Date().toISOString().slice(0, 10)
  const { problems } = rebrand(clientDir, { modifiedOn })
  if (problems.length) {
    console.error(`[fork.rebrand] [fail] problems=${problems.length} - the rename could not be applied:\n${problems.join('\n')}`)
    process.exit(1)
  }
  console.log(`[fork.rebrand] [end] name=${NEW_NAME} modifiedOn=${modifiedOn} - renamed the app`)
}
