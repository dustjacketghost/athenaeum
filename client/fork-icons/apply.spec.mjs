import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  applyIcons,
  ensureImport,
  ICON_CREDIT,
  noticeFamilies,
  NOTICES_FILE,
  redirectImport,
  SOLID_CSS_FILE,
  TAXONOMY_FILE,
  usedFamilies,
  WEIGHT,
} from './apply.mjs'
import { toNodes } from './make-icons.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const clientDir = join(here, '..')
const readJson = (name) => JSON.parse(readFileSync(join(here, name), 'utf8'))

describe('fork icons', () => {
  it('still finds everything it changes in the current source and icon package', () => {
    expect(applyIcons(clientDir, { write: false }).problems).toEqual([])
  })

  it('keeps a drawing for every choice and no others', () => {
    const choices = readJson('choices.json')
    const chosen = new Set([choices.icons, choices.extra, choices.solid].flatMap(Object.values))
    expect(Object.keys(readJson('icons.json')).sort()).toEqual([...chosen].sort())
  })

  it('draws a chosen icon under its Lucide name', () => {
    const { modules } = applyIcons(clientDir, { write: false })
    const search = modules.get('search')
    expect(search).toContain('"name":"search"')
    expect(search).toContain(JSON.stringify(readJson('icons.json')[readJson('choices.json').icons.search]))
    expect(search).toContain('export { __iconData, Icon as default };')
  })

  it('gives an icon that can be on both drawings, and leaves the others alone', () => {
    const { modules } = applyIcons(clientDir, { write: false })
    const drawings = readJson('icons.json')
    const { icons, solid } = readJson('choices.json')
    const { node } = JSON.parse(modules.get('lock').match(/__iconData = (.*);/)[1])
    const shown = (display) =>
      node
        .filter(([, attrs]) => attrs.display === display)
        .map(([tag, attrs]) => {
          const rest = { ...attrs }
          delete rest.display
          return [tag, rest]
        })
    expect(shown('var(--icon-line, inline)')).toEqual(drawings[icons.lock])
    expect(shown('var(--icon-solid, none)')).toEqual(drawings[solid.lock])
    expect(modules.get('search')).not.toContain('--icon-solid')
  })

  it('only keeps icons always solid that have a solid drawing, and loads the styles', () => {
    const { files } = applyIcons(clientDir, { write: false })
    const css = files.get(SOLID_CSS_FILE)
    const { solid } = readJson('choices.json')
    const always = [...css.matchAll(/\.lucide-([a-z0-9-]+)/g)].map(([, name]) => name)
    expect(always.length).toBeGreaterThan(0)
    expect(always.filter((name) => !solid[name])).toEqual([])
    expect(files.get('src/main.ts')).toMatch(/^import '\.\/assets\/main\.css'\nimport '\.\/assets\/fork-solid-icons\.css'$/m)
  })

  it('tells a series from a library, and adds to a collection with a folder', () => {
    const { files } = applyIcons(clientDir, { write: false })
    expect(files.get('src/components/browse-header/BrowseLibraryPicker.vue')).toContain('LibraryBig as Library')
    expect(files.get('src/features/book/components/BookListRow.vue')).toContain('Library as LibraryBig')
    expect(files.get('src/features/collection/components/AddToCollectionSheet.vue')).toContain('FolderPlus as Library')
  })

  it('gives authors, several users, languages and Not Interested their own icons', () => {
    const { files } = applyIcons(clientDir, { write: false })
    expect(files.get('src/features/book/lib/filter-fields.ts')).toContain("import User from '@lucide/vue/dist/esm/icons/job-author.mjs'")
    expect(files.get('src/composables/useSidebarNav.ts')).toContain("import Users from '@lucide/vue/dist/esm/icons/job-authors.mjs'")
    expect(files.get('src/features/admin/AccountActivityPage.vue')).toContain('Users as UsersRound')
    expect(files.get('src/features/settings/lib/settings-nav.ts')).toContain('Languages as Globe')
    expect(files.get('src/features/book/composables/useBookStatus.ts')).toContain(
      "import Ban from '@lucide/vue/dist/esm/icons/job-not-interested.mjs'",
    )
  })

  it('uses one arrow for Retry and leaves refresh and rebuild alone', () => {
    const { files } = applyIcons(clientDir, { write: false })
    const storyGuide = files.get('src/features/story-guide/components/StoryGuideCard.vue')
    expect(storyGuide).toContain('retry: RotateCw,')
    expect(storyGuide).toContain('rebuild: RotateCcw,')
    const problemStrip = files.get('src/features/settings/libraries/components/LibraryProblemStrip.vue')
    expect(problemStrip.match(/<RotateCw /g)).toHaveLength(1)
    expect(problemStrip.match(/<RefreshCw /g)).toHaveLength(1)
    expect(files.get('src/features/auth/LoginPage.vue')).toContain('RotateCw as RefreshCw')
  })

  it('thins the icons drawn from a stored name and credits the families in About', () => {
    const { files } = applyIcons(clientDir, { write: false })
    expect(files.get('src/components/LucideSymbolIcon.vue')).toContain(`stroke-width="${WEIGHT}"`)
    expect(JSON.parse(files.get('src/locales/en.json')).components.legalNotices.contributors).toContain(ICON_CREDIT)
  })

  it("ships every family's own license text and links it from About", () => {
    const { files } = applyIcons(clientDir, { write: false })
    const notices = files.get(NOTICES_FILE)
    expect(notices).toBe(readFileSync(join(here, 'NOTICES.txt'), 'utf8'))
    const used = usedFamilies(readJson('choices.json'), JSON.parse(readFileSync(join(clientDir, TAXONOMY_FILE), 'utf8')))
    expect([...noticeFamilies(notices)].sort()).toEqual([...used].sort())
    expect(notices).toContain('Permission is hereby granted, free of charge')
    expect(notices).toContain('https://creativecommons.org/licenses/by/4.0/')
    const about = files.get('src/components/legal/LegalNotices.vue')
    expect(about.match(/href="\/icon-licenses\.txt"/g)).toHaveLength(1)
  })

  it('gives the stored-name icon files a folder name that changes with the drawings', () => {
    const { version } = applyIcons(clientDir, { write: false })
    expect(version).toMatch(/^\d+\.\d+\.\d+-fork\.[0-9a-f]{8}$/)
    expect(applyIcons(clientDir, { write: false }).version).toBe(version)
    // The server caches a Lucide folder forever only when its name looks like a package version.
    expect(version).toMatch(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/)
  })

  it('redirects one imported name without touching the others', () => {
    const source = "import { Check, Users, X } from '@lucide/vue'\nconst icon = Users\n"
    expect(redirectImport(source, 'Users', 'UsersRound')).toBe("import { Check, UsersRound as Users, X } from '@lucide/vue'\nconst icon = Users\n")
    expect(redirectImport(source, 'Users', 'job-authors', ['job-authors'])).toBe(
      "import { Check, X } from '@lucide/vue'\nimport Users from '@lucide/vue/dist/esm/icons/job-authors.mjs'\nconst icon = Users\n",
    )
    expect(redirectImport("import { Users } from '@lucide/vue'\n", 'Users', 'job-authors', ['job-authors'])).toBe(
      "import Users from '@lucide/vue/dist/esm/icons/job-authors.mjs'\n",
    )
    expect(redirectImport("import {\n  User,\n  Users,\n} from '@lucide/vue'\n", 'User', 'UserRound')).toBe(
      "import {\n  UserRound as User,\n  Users,\n} from '@lucide/vue'\n",
    )
    expect(redirectImport(source, 'User', 'UserRound')).toBeNull()
    expect(redirectImport("import { Users as People } from '@lucide/vue'\n", 'Users', 'UsersRound')).toBeNull()
  })

  it('adds a missing import once', () => {
    const source = "import { Check } from '@lucide/vue'\n"
    expect(ensureImport(source, 'RotateCw')).toBe("import { RotateCw, Check } from '@lucide/vue'\n")
    expect(ensureImport(ensureImport(source, 'RotateCw'), 'RotateCw')).toBe("import { RotateCw, Check } from '@lucide/vue'\n")
    expect(ensureImport("import { ref } from 'vue'\n", 'RotateCw')).toBeNull()
  })

  it('leaves colour and weight to the website for lines, and sets them for solid shapes', () => {
    const body = '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><path d="M1 1h2"/></g>'
    expect(toNodes('hugeicons:line', body)).toEqual([['path', { d: 'M1 1h2' }]])
    expect(toNodes('solar:dot', '<circle cx="12" cy="12" r="2" fill="currentColor"/>')).toEqual([
      ['circle', { cx: '12', cy: '12', r: '2', fill: 'currentColor', stroke: 'none' }],
    ])
    expect(toNodes('solar:square', '<path fill="none" stroke="currentColor" stroke-width="1.5" d="M1 1h2"/>')).toEqual([
      ['path', { d: 'M1 1h2', 'stroke-linecap': 'butt', 'stroke-linejoin': 'miter' }],
    ])
  })

  it('thins a heavier family to the shared weight and refuses what it cannot convert', () => {
    const heavy = '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M1 1h2"/>'
    expect(toNodes('coolicons:line', heavy)).toEqual([['path', { d: 'M1 1h2' }]])
    expect(toNodes('hugeicons:line', heavy)).toEqual([['path', { d: 'M1 1h2', 'stroke-width': 2 }]])
    expect(() => toNodes('solar:mask', '<mask id="a"><path d="M1 1h2"/></mask>')).toThrow()
    expect(() => toNodes('solar:red', '<path fill="#f00" d="M1 1h2"/>')).toThrow()
  })
})
