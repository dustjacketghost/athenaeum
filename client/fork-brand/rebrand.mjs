#!/usr/bin/env node
// Fork-only: shows the app as "Athenaeum" with Hads' temple logo instead of BookOrbit's name and
// logo. It runs on the build's copy of client/ just before `vite build` (see the Dockerfile), so
// the source files keep matching upstream and the twice-weekly upstream merges never conflict
// with the rename.
//
// Every edit must find what it looks for. When an upstream change moves or rewords one of them,
// fork-brand/rebrand.spec.ts fails on the PR that brings the change in, before it can break a
// build.

import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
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

// Upstream's sidebar shows its galaxy wordmark, and its galaxy sign alone when the sidebar is folded.
const SIDEBAR_BRAND = /<BrandWordmark :height="[^"]*" class="([^"]*)" \/>\s*<BrandMark :size="[^"]*" class="[^"]*" \/>/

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
  // The SVG icon would win over the temple favicon.ico in browsers that read both.
  { file: 'index.html', find: /\s*<link rel="icon" href="\/favicon\.svg" sizes="any" type="image\/svg\+xml" \/>/, replace: '' },
  {
    // The sidebar name is set like the Android app's: light spaced capitals in Roboto (fork-brand.css).
    file: 'src/components/AppSidebar.vue',
    find: SIDEBAR_BRAND,
    replace: `<img src="${SIDEBAR_LOGO_SRC}" alt="" aria-hidden="true" class="h-9 w-9 shrink-0 object-contain" />
          <span class="truncate leading-none text-sidebar-foreground athenaeum-wordmark athenaeum-wordmark-sidebar group-data-[collapsible=icon]:hidden">${NEW_NAME}</span>`,
  },
]

/**
 * Hads keeps the sign-in pages as they were before BookOrbit's Dec 2026 galaxy redesign: the
 * bookplate card over the sign-in picture. The old files in fork-brand/old-sign-in are copied over
 * upstream's at build time. Each replaced upstream file is pinned by the start of its sha256, so
 * when upstream changes one the check fails and the old copy gets the same change by hand before
 * the hash is updated. AuthPlate.vue is fork-only and replaces nothing.
 */
export const OLD_SIGN_IN = {
  'src/features/auth/ForgotPasswordPage.vue': '661264643fc18f63',
  'src/features/auth/LoginPage.vue': 'c5c2d8c999e3262e',
  'src/features/auth/MagicLinkLoginView.vue': '3f6689a1c5f7e6e9',
  'src/features/auth/OidcCallbackPage.vue': 'd9c8a0fc2aa62f1f',
  'src/features/auth/RegisterPage.vue': '3f6bf4662d174e6a',
  'src/features/auth/ResetPasswordPage.vue': '80f875eb3b28a2a7',
  'src/features/auth/SetupPage.vue': 'f13871501350210c',
  'src/features/auth/components/AuthField.vue': 'b424dfb5b9b14a5d',
  'src/features/auth/components/AuthSubmit.vue': '9026bce68d2cb267',
  'src/features/auth/components/AuthAlert.vue': 'b5fd95943ed54d5e',
  'src/features/auth/components/AuthPlate.vue': null,
}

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

  const oldSignInDir = join(dirname(fileURLToPath(import.meta.url)), 'old-sign-in')
  for (const [file, pinned] of Object.entries(OLD_SIGN_IN)) {
    const target = join(clientDir, file)
    if (pinned === null) {
      if (existsSync(target)) problems.push(`${file}: upstream now has this file, so the fork's old copy would replace it`)
    } else if (!existsSync(target)) {
      problems.push(`${file}: upstream removed this file`)
    } else {
      const hash = createHash('sha256').update(readFileSync(target)).digest('hex').slice(0, 16)
      if (hash !== pinned) problems.push(`${file}: upstream changed it (sha256 ${hash}), carry the change into fork-brand/old-sign-in`)
    }
    files.set(file, readFileSync(join(oldSignInDir, file.replace(/^src\//, '')), 'utf8'))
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
