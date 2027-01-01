#!/usr/bin/env node
// Fork-only: draws the interface with the icons Hads chose (Huge Icons as the base, with Solar,
// IconOven and a few others) instead of Lucide's. Like fork-brand/rebrand.mjs it runs on the
// build's copy of client/ just before `vite build` (see the Dockerfile), so the source keeps
// matching upstream and the twice-weekly upstream merges never conflict with it.
//
// Most icons change without touching a source file: the build's copy of @lucide/vue gets a new
// drawing under each Lucide name. An icon with a solid drawing carries both, and solid-icons.css
// shows the solid one while its page, tab or option is on. The source edits below cover the places
// where one Lucide icon is split by meaning (an author is not a user, Retry is not Refresh).
//
// Every edit must find what it looks for. When an upstream change moves one of them,
// fork-icons/apply.spec.mjs fails on the PR that brings the change in, before it can break a
// build.

import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const LUCIDE = '@lucide/vue'
const MARKER = '// fork-icons'

/** The line weight of the chosen families. Lucide draws at 2. */
export const WEIGHT = 1.5

export const ICON_CREDIT =
  'Icons: Huge Icons, IconOven, Iconaut, coolicons, Kubai Icons, Keyline Icons, Tabler Icons, ProIcons and Reicon (MIT), Solar by 480 Design (CC BY 4.0), Lucide and Lucide Extended (ISC).'
/** The genre and age group drawings, which live in the source. */
export const TAXONOMY_FILE = 'src/features/age-groups/lib/taxonomy-icons.json'
const CREDIT_KEY = ['components', 'legalNotices', 'contributors']

/** Where the build puts the families' own license texts (NOTICES.txt), so every copy carries them. */
export const NOTICES_FILE = 'public/icon-licenses.txt'
const NOTICES_LINK =
  '<a href="/icon-licenses.txt" target="_blank" rel="noopener noreferrer" class="font-medium text-primary underline-offset-4 hover:underline">Icon licenses</a>'

/** Where the build puts solid-icons.css, which main.ts then imports. */
export const SOLID_CSS_FILE = 'src/assets/fork-solid-icons.css'
/** Each drawing is shown or hidden by a CSS variable, so it also works inside the stored icons' <use>. */
const LINE_DISPLAY = 'var(--icon-line, inline)'
const SOLID_DISPLAY = 'var(--icon-solid, none)'

const AUTHOR = 'job-author'
const AUTHORS = 'job-authors'
const NOT_INTERESTED = 'job-not-interested'
const CAWPILE_EXTRAS = [
  ['UserRound', 'cawpile-characters'],
  ['PenLine', 'cawpile-writing'],
  ['Route', 'cawpile-plot'],
  ['Eye', 'cawpile-intrigue'],
]
const CAWPILE_FILES = ['features/book/lib/filter-fields.ts', 'features/book/lib/sort-fields.ts', 'features/book/lib/cawpile-slot-icons.ts']

/**
 * Places where every use of one imported icon in a file means something that has its own icon.
 * [file under src, the imported name, the Lucide icon or extra drawing it becomes]
 */
export const IMPORT_EDITS = [
  ['features/book/components/detail/DiscoverRow.vue', 'User', AUTHOR],
  ['features/book/lib/filter-fields.ts', 'User', AUTHOR],
  ['features/book/lib/sort-fields.ts', 'User', AUTHOR],
  ['features/book-requests/components/RequestSearchPanel.vue', 'User', AUTHOR],
  ['features/discover-hub/components/FollowingSettings.vue', 'UserRound', AUTHOR],
  ['features/discover-hub/components/ReleaseFollows.vue', 'UserRound', AUTHOR],
  ['features/author/components/AuthorPenNameChooser.vue', 'UserRound', AUTHOR],

  ['composables/useSidebarNav.ts', 'Users', AUTHORS],
  ['features/book-metadata-fetch/components/FetchRunPill.vue', 'Users', AUTHORS],
  ['features/book-metadata-fetch/components/FetchRunCard.vue', 'Users', AUTHORS],
  ['features/statistics/statistics-chart-meta.ts', 'UserRound', AUTHORS],
  ['features/statistics/library/components/AuthorsCard.vue', 'UserRound', AUTHORS],
  ['features/statistics/library/components/LibraryOverviewBand.vue', 'Users', AUTHORS],
  ['features/notifications/lib/notification-category-groups.ts', 'Users', AUTHORS],
  ['features/tools/names/lib/kinds.ts', 'Users', AUTHORS],
  ['features/dashboard/lib/widget-icons.ts', 'Users', AUTHORS],

  // Several users. The round pair stays for "Merge authors" only.
  ['features/admin/AccountActivityPage.vue', 'UsersRound', 'Users'],
  ['features/email/components/EmailRecipientsTab.vue', 'UsersRound', 'Users'],

  // A language is not the internet.
  ['features/auth/components/AuthAppearanceToolbar.vue', 'Globe', 'Languages'],
  ['features/settings/lib/settings-nav.ts', 'Globe', 'Languages'],

  ['features/book/composables/useBookStatus.ts', 'Ban', NOT_INTERESTED],

  // A series and a library each have their own icon, and adding to a collection is a folder.
  ...[
    'components/browse-header/BrowseLibraryPicker.vue',
    'features/achievements/components/AchievementShelf.vue',
    'features/admin/components/UserRosterTable.vue',
    'features/audit/audit-display.ts',
    'features/book-dock/components/LibraryDocksTable.vue',
    'features/book-requests/components/BookMissingFormatRequest.vue',
    'features/book-requests/components/ReleasePickerPanel.vue',
    'features/book-requests/components/RequestDetailPanel.vue',
    'features/book-requests/components/RequestSearchPanel.vue',
    'features/book-requests/components/RequestUploadSection.vue',
    'features/settings/KoreaderSettings.vue',
    'features/settings/metadata-preferences/components/FieldRulesScopeTabs.vue',
    'features/setup-overview/lib/icons.ts',
  ].map((file) => [file, 'Library', 'LibraryBig']),
  ...[
    'features/book/components/BookListRow.vue',
    'features/book/components/table/BookTableCollapsedSeriesCell.vue',
    'features/dashboard/lib/widget-icons.ts',
  ].map((file) => [file, 'LibraryBig', 'Library']),
  ...[
    'features/book/components/detail/layouts/parts/LayoutActions.vue',
    'features/book/components/detail/tabs/DetailsTab.vue',
    'features/collection/components/AddToCollectionSheet.vue',
  ].map((file) => [file, 'Library', 'FolderPlus']),

  // Writing details into files is the pen on a file, renaming them the pen with a line.
  ['features/library/components/LibraryCreatorModal.vue', 'FilePenLine', 'FilePen'],
  ['features/settings/libraries/components/LibraryAutomationList.vue', 'Pencil', 'FilePenLine'],

  // The ship is the Library Dock only. The list of metadata sources keeps the box.
  ['features/settings/metadata-preferences/components/ProviderDirectoryPanel.vue', 'PackageOpen', 'job-provider-list'],

  // CAWPILE's Characters, Writing, Plot and Intrigue have their own icons, apart from these icons' other uses.
  ...CAWPILE_FILES.flatMap((file) => CAWPILE_EXTRAS.map(([name, extra]) => [file, name, extra])),

  // Scene skip results: a clear book and a book with scenes found each have their own icon.
  ['features/scene-skip/components/SceneSkipCardBody.vue', 'ShieldCheck', 'scene-skip-clear'],
  ['features/scene-skip/components/SceneSkipCardBody.vue', 'ShieldAlert', 'scene-skip-found'],
  ['features/scene-skip/components/SceneSkipCardBody.vue', 'TriangleAlert', 'scene-skip-failed'],
  ['features/scene-skip/components/SceneSkipCoverMark.vue', 'ShieldCheck', 'scene-skip-clear'],
  ['features/scene-skip/components/SceneSkipCoverMark.vue', 'ShieldAlert', 'scene-skip-found'],

  // Retry is one arrow everywhere. Refresh, reset and rebuild keep theirs.
  ['views/DashboardView.vue', 'RefreshCw', 'RotateCw'],
  ['features/book-dock/components/BookDockListBar.vue', 'RefreshCw', 'RotateCw'],
  ['features/book/components/metadata-match/MetadataMatchRail.vue', 'RefreshCw', 'RotateCw'],
  ['features/auth/LoginPage.vue', 'RefreshCw', 'RotateCw'],
  ['features/book-metadata-fetch/components/AuthorEnrichmentReportModal.vue', 'RefreshCw', 'RotateCw'],
  ['features/book-metadata-fetch/components/BookMetadataFetchReportModal.vue', 'RefreshCw', 'RotateCw'],
  ['features/book-metadata-fetch/components/FetchRunCard.vue', 'RotateCcw', 'RotateCw'],
  ['features/library/components/LibraryCreatorAccess.vue', 'RefreshCw', 'RotateCw'],
  ['features/book-requests/components/RequestDetailPanel.vue', 'RefreshCw', 'RotateCw'],
  ['features/reader/epub/components/DictionaryPopover.vue', 'RefreshCw', 'RotateCw'],
  ['features/reader/epub/components/TranslationPanel.vue', 'RefreshCw', 'RotateCw'],
  ['features/settings/metadata-auto-fetch/components/AutoFetchQueueBand.vue', 'RefreshCw', 'RotateCw'],
  ['features/annotations/components/AnnotationSyncDetailPanel.vue', 'RefreshCw', 'RotateCw'],
  ['features/dashboard/components/DashboardScroller.vue', 'RefreshCw', 'RotateCw'],
  ['features/jobs/lib/job-presentation.ts', 'RotateCcw', 'RotateCw'],
  ['features/book/components/VirtualBookTable.vue', 'RotateCcw', 'RotateCw'],
  ['features/book/components/detail/tabs/AddBookFileModal.vue', 'RotateCcw', 'RotateCw'],
  ['features/library/components/BookUploadModal.vue', 'RotateCcw', 'RotateCw'],
  ['features/book-requests/components/RequestUploadSection.vue', 'RotateCcw', 'RotateCw'],
  ['features/book-requests/components/RequestDetailPanel.vue', 'RotateCcw', 'RotateCw'],
  ['features/read-aloud/components/ReadAloudJobCard.vue', 'RotateCcw', 'RotateCw'],
  ['features/email/components/EmailDeliveryStatus.vue', 'RotateCcw', 'RotateCw'],
]

/** Places where only one of a file's uses of an icon changes. Each `find` must match once. */
export const TEXT_EDITS = [
  {
    file: 'main.ts',
    find: /^import '\.\/assets\/main\.css'$/gm,
    replace: "import './assets/main.css'\nimport './assets/fork-solid-icons.css'",
  },
  ...[
    'features/admin/UserFormDrawer.vue',
    'features/book-requests/components/QuickRequestCard.vue',
    'features/library/components/LibraryCreatorModal.vue',
    'features/library/components/folder-picker/FolderPickerTreeRow.vue',
  ].map((file) => ({ file, find: /\bLibrary as LibraryIcon\b/g, replace: 'LibraryBig as LibraryIcon' })),
  { file: 'features/settings/lib/settings-nav.ts', find: /icon: Library,/g, replace: 'icon: LibraryBig,', uses: 'LibraryBig' },
  ...[
    ['file_write_back_completed', 'FilePen'],
    ['file_write_back_failed', 'FilePen'],
    ['file_rename_completed', 'FilePenLine'],
    ['file_rename_failed', 'FilePenLine'],
  ].map(([event, icon]) => ({
    file: 'features/notifications/composables/useNotificationPresentation.ts',
    find: new RegExp(`${event}: FileDown,`, 'g'),
    replace: `${event}: ${icon},`,
    uses: icon,
  })),
  // The usual dim gray is hard to see on a dark cover.
  {
    file: 'features/book/composables/useBookStatus.ts',
    find: /not_interested: 'text-zinc-500'/g,
    replace: "not_interested: 'text-zinc-500 dark:text-[oklch(.78_.016_286)]'",
  },
  {
    file: 'components/legal/LegalNotices.vue',
    find: /^( *)(<p>\{\{ t\('components\.legalNotices\.contributors'\) \}\}<\/p>)$/gm,
    replace: `$1$2\n$1<p>${NOTICES_LINK}</p>`,
  },
  {
    file: 'components/LucideSymbolIcon.vue',
    find: /stroke-width="2"/g,
    replace: `stroke-width="${WEIGHT}"`,
  },
  {
    file: 'features/story-guide/components/StoryGuideCard.vue',
    find: /retry: RefreshCw,(?=\n {2}keepBuilding:)/g,
    replace: 'retry: RotateCw,',
    uses: 'RotateCw',
  },
  {
    file: 'features/story-guide/components/StoryGuideCard.vue',
    find: /(?<=resume: Play,\n {2})retry: RefreshCw,/g,
    replace: 'retry: RotateCw,',
    uses: 'RotateCw',
  },
  {
    file: 'features/book-requests/components/ReleasePickerPanel.vue',
    find: /<RefreshCw (:size="14" aria-hidden="true" \/>\s*\{\{ t\('bookRequests\.releases\.clientProblem\.retry'\) \}\})/g,
    replace: '<RotateCw $1',
    uses: 'RotateCw',
  },
  {
    file: 'features/settings/libraries/components/LibraryProblemStrip.vue',
    find: /<RefreshCw (:size="13" aria-hidden="true" \/>\s*\{\{ t\('settings\.admin\.libraries\.problem\.retry'\) \}\})/g,
    replace: '<RotateCw $1',
    uses: 'RotateCw',
  },
]

const WEIGHT_FIND = 'strokeWidth: strokeWidth ?? strokeWidthKebabCase ?? contextStrokeWidth,'
// Scales rather than replaces, so a place that asks for a bolder icon keeps its emphasis.
const WEIGHT_REPLACE = `strokeWidth: Number(strokeWidth ?? strokeWidthKebabCase ?? contextStrokeWidth) * ${WEIGHT / 2} || (strokeWidth ?? strokeWidthKebabCase ?? contextStrokeWidth), ${MARKER}`

const VERSION_SUFFIX = /-fork\.[0-9a-f]+$/

const LUCIDE_IMPORT = /import\s*\{([^}]*)\}\s*from\s*'@lucide\/vue'/g
const specifier = (name) => new RegExp(`(^|[\\s,])${name}(?=\\s*(?:,|$))`)

function lucideImportWith(text, name) {
  return [...text.matchAll(LUCIDE_IMPORT)].find((match) => specifier(name).test(match[1]))
}

/** Points one imported Lucide name at another icon. Returns null when the import is not there. */
export function redirectImport(text, name, to, extraNames = []) {
  const match = lucideImportWith(text, name)
  if (!match) return null
  const before = text.slice(0, match.index)
  const after = text.slice(match.index + match[0].length)
  if (!extraNames.includes(to)) {
    return `${before}${match[0].replace(match[1], match[1].replace(specifier(name), `$1${to} as ${name}`))}${after}`
  }
  const rest = match[1].replace(new RegExp(`(^|[\\s,])${name}\\s*,?\\s*`), '$1')
  const kept = rest.trim() ? `${match[0].replace(match[1], rest)}\n` : ''
  return `${before}${kept}import ${name} from '${LUCIDE}/dist/esm/icons/${to}.mjs'${after}`
}

/** Adds a Lucide name to a file's import when it is not there yet. */
export function ensureImport(text, name) {
  if (lucideImportWith(text, name)) return text
  const match = LUCIDE_IMPORT.exec(text)
  LUCIDE_IMPORT.lastIndex = 0
  if (!match) return null
  return text.replace(match[0], match[0].replace(match[1], ` ${name},${match[1]}`))
}

function shownBy(node, display) {
  return node.map(([tag, attrs]) => [tag, { ...attrs, display }])
}

function iconModule(file, line, solid) {
  const node = solid ? [...shownBy(line, LINE_DISPLAY), ...shownBy(solid, SOLID_DISPLAY)] : line
  return [
    MARKER,
    "import createLucideIcon from '../createLucideIcon.mjs';",
    '',
    `const __iconData = ${JSON.stringify({ name: file, size: 24, node })};`,
    'const Icon = createLucideIcon(__iconData);',
    '',
    'export { __iconData, Icon as default };',
    '',
  ].join('\n')
}

// pnpm hard-links package files to its store, so a file is removed before it is written.
function replaceFile(path, text) {
  rmSync(path, { force: true })
  writeFileSync(path, text)
}

/** The families NOTICES.txt has an entry for: each entry is named "Icons: <family> (<Iconify prefix>)". */
export function noticeFamilies(notices) {
  return new Set([...notices.matchAll(/^Icons: .+ \(([a-z0-9-]+)\)$/gm)].map((match) => match[1]))
}

/** Every family the website draws from, the genre and age group drawings included. */
export function usedFamilies(choices, taxonomy) {
  const ids = [...Object.values(choices.icons), ...Object.values(choices.extra), ...Object.values(choices.solid), ...Object.keys(taxonomy)]
  return new Set([...ids.map((id) => id.split(':')[0]), 'lucide'])
}

function addCredit(catalog) {
  const parent = CREDIT_KEY.slice(0, -1).reduce((node, key) => node?.[key], catalog)
  const key = CREDIT_KEY.at(-1)
  if (typeof parent?.[key] !== 'string') return false
  if (!parent[key].includes(ICON_CREDIT)) parent[key] = `${parent[key]} ${ICON_CREDIT}`
  return true
}

/**
 * Applies the icons to a client folder. With `write: false` nothing is changed and the result
 * only lists what could not be applied, which is what the test checks.
 */
export function applyIcons(clientPath, { write = true } = {}) {
  const clientDir = resolve(clientPath)
  const problems = []
  const choices = JSON.parse(readFileSync(join(HERE, 'choices.json'), 'utf8'))
  const drawings = JSON.parse(readFileSync(join(HERE, 'icons.json'), 'utf8'))
  const extraNames = Object.keys(choices.extra)

  const esmDir = join(dirname(createRequire(join(clientDir, 'package.json')).resolve(`${LUCIDE}/package.json`)), 'dist', 'esm')
  const iconPath = (file) => join(esmDir, 'icons', `${file}.mjs`)
  const modules = new Map()
  for (const file of Object.keys(choices.solid)) {
    if (!choices.icons[file] && !choices.extra[file]) problems.push(`choices.json has a solid but no line drawing for ${file}`)
  }
  for (const [file, id] of [...Object.entries(choices.icons), ...Object.entries(choices.extra)]) {
    const solidId = choices.solid[file]
    const isExtra = extraNames.includes(file)
    const present = existsSync(iconPath(file))
    if (!drawings[id]) problems.push(`icons.json has no drawing for ${id}: run make-icons.mjs`)
    else if (solidId && !drawings[solidId]) problems.push(`icons.json has no drawing for ${solidId}: run make-icons.mjs`)
    else if (!isExtra && !present) problems.push(`${LUCIDE} has no icon named ${file}`)
    else if (isExtra && present && !readFileSync(iconPath(file), 'utf8').startsWith(MARKER))
      problems.push(`${LUCIDE} now has its own icon named ${file}`)
    else modules.set(file, iconModule(file, drawings[id], drawings[solidId]))
  }

  // Stored icon names are drawn from files in a folder named after the package version, which
  // browsers and the offline cache keep forever. A new set of drawings needs a new folder name.
  const packagePath = join(esmDir, '..', '..', 'package.json')
  const packageJson = JSON.parse(readFileSync(packagePath, 'utf8'))
  const digest = createHash('sha256')
    .update(JSON.stringify([WEIGHT, ...modules]))
    .digest('hex')
    .slice(0, 8)
  const version = `${packageJson.version.replace(VERSION_SUFFIX, '')}-fork.${digest}`

  const weightPath = join(esmDir, 'Icon.mjs')
  const weightSource = readFileSync(weightPath, 'utf8')
  if (!weightSource.includes(WEIGHT_FIND) && !weightSource.includes(WEIGHT_REPLACE)) {
    problems.push(`${LUCIDE} Icon.mjs: could not find the line weight to change`)
  }

  const files = new Map()
  const read = (file) => {
    if (!files.has(file)) files.set(file, readFileSync(join(clientDir, file), 'utf8'))
    return files.get(file)
  }
  const update = (file, text, problem) => {
    if (text === null) problems.push(`${file}: ${problem}`)
    else files.set(file, text)
  }

  for (const [name, importName, to] of IMPORT_EDITS) {
    const file = `src/${name}`
    update(file, redirectImport(read(file), importName, to, extraNames), `no longer imports ${importName} from ${LUCIDE}`)
  }
  for (const edit of TEXT_EDITS) {
    const file = `src/${edit.file}`
    const found = read(file).match(edit.find)?.length ?? 0
    if (found !== 1) {
      problems.push(`${file}: found ${edit.find} ${found} times, expected once`)
      continue
    }
    const text = read(file).replace(edit.find, edit.replace)
    update(file, edit.uses ? ensureImport(text, edit.uses) : text, `has no ${LUCIDE} import to add ${edit.uses} to`)
  }

  const localeDir = join(clientDir, 'src/locales')
  for (const name of readdirSync(localeDir).filter((f) => f.endsWith('.json'))) {
    const file = `src/locales/${name}`
    const catalog = JSON.parse(read(file))
    if (!addCredit(catalog) && name === 'en.json') problems.push(`${file}: no ${CREDIT_KEY.join('.')} to add the icon credit to`)
    files.set(file, `${JSON.stringify(catalog, null, 2)}\n`)
  }

  const notices = readFileSync(join(HERE, 'NOTICES.txt'), 'utf8')
  for (const family of usedFamilies(choices, JSON.parse(read(TAXONOMY_FILE)))) {
    if (!noticeFamilies(notices).has(family)) problems.push(`NOTICES.txt has no license entry for the ${family} icons`)
  }
  files.set(NOTICES_FILE, notices)
  files.set(SOLID_CSS_FILE, readFileSync(join(HERE, 'solid-icons.css'), 'utf8'))

  if (write && problems.length === 0) {
    for (const [file, text] of modules) replaceFile(iconPath(file), text)
    replaceFile(weightPath, weightSource.replace(WEIGHT_FIND, WEIGHT_REPLACE))
    replaceFile(packagePath, `${JSON.stringify({ ...packageJson, version }, null, 2)}\n`)
    for (const [file, text] of files) writeFileSync(join(clientDir, file), text)
  }
  return { problems, files, modules, version }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const clientDir = resolve(process.argv[2] ?? join(HERE, '..'))
  const { problems, files, modules, version } = applyIcons(clientDir)
  if (problems.length) {
    console.error(`[fork.icons] [fail] problems=${problems.length} - the icons could not be applied:\n${problems.join('\n')}`)
    process.exit(1)
  }
  console.log(`[fork.icons] [end] icons=${modules.size} files=${files.size} weight=${WEIGHT} version=${version} - drew the fork's icons`)
}
