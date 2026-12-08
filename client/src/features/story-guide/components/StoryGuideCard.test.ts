import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ServerFeature, StoryGuideInfo, StoryGuideStatus, StoryGuidesAppInfo } from '@bookorbit/types'
import type * as StoryGuideApi from '../api/story-guide.api'
import type * as FilesApi from '../api/story-guide-files.api'
import type * as HubLookupApi from '../api/story-guide-hub-lookup.api'
import type * as ReportApi from '../api/story-guide-report.api'

const mocks = vi.hoisted(() => ({
  permissions: new Set<string>(),
  features: ['story-guides'] as string[],
  storyGuides: { building: true, served: true } as StoryGuidesAppInfo | null,
}))

vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user: { value: null } }) }))

vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: (name: string) => mocks.permissions.has(name), isDemoRestrictedAccount: { value: false } }),
}))

vi.mock('@/features/settings/composables/useAppInfo', async () => {
  const { ref } = await import('vue')
  return {
    useAppInfo: () => ({
      ensureAppInfo: () => Promise.resolve(),
      supportsFeature: (feature: ServerFeature) => mocks.features.includes(feature),
      storyGuides: ref(mocks.storyGuides),
    }),
  }
})

vi.mock('vue-sonner', () => ({ toast: { error: vi.fn<(message: string) => void>(), success: vi.fn<(message: string) => void>() } }))

vi.mock('../api/story-guide.api', () => ({
  getStoryGuideStatus: vi.fn<typeof StoryGuideApi.getStoryGuideStatus>(),
  buildStoryGuide: vi.fn<typeof StoryGuideApi.buildStoryGuide>(),
  retryStoryGuide: vi.fn<typeof StoryGuideApi.retryStoryGuide>(),
  cancelStoryGuide: vi.fn<typeof StoryGuideApi.cancelStoryGuide>(),
  deleteStoryGuide: vi.fn<typeof StoryGuideApi.deleteStoryGuide>(),
  matchStoryGuide: vi.fn<typeof StoryGuideApi.matchStoryGuide>(),
}))

vi.mock('../api/story-guide-hub-lookup.api', () => ({
  getStoryGuideHubLookup: vi.fn<typeof HubLookupApi.getStoryGuideHubLookup>(),
}))

vi.mock('../api/story-guide-report.api', () => ({
  getStoryGuideBuildReport: vi.fn<typeof ReportApi.getStoryGuideBuildReport>(),
}))

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn<() => Promise<void>>() }) }))

vi.mock('../api/story-guide-files.api', () => ({
  sendStoryGuideFile: vi.fn<typeof FilesApi.sendStoryGuideFile>(),
  getStoryGuideImport: vi.fn<typeof FilesApi.getStoryGuideImport>(),
  decideStoryGuideImport: vi.fn<typeof FilesApi.decideStoryGuideImport>(),
  moveStoryGuideImport: vi.fn<typeof FilesApi.moveStoryGuideImport>(),
  removeStoryGuideImport: vi.fn<typeof FilesApi.removeStoryGuideImport>(),
  getStoryGuideExport: vi.fn<typeof FilesApi.getStoryGuideExport>(),
  downloadStoryGuideFile: vi.fn<typeof FilesApi.downloadStoryGuideFile>(),
  restoreStoryGuide: vi.fn<typeof FilesApi.restoreStoryGuide>(),
}))

import * as storyGuideApi from '../api/story-guide.api'
import * as filesApi from '../api/story-guide-files.api'
import * as hubLookupApi from '../api/story-guide-hub-lookup.api'
import * as reportApi from '../api/story-guide-report.api'
import StoryGuideCard from './StoryGuideCard.vue'

const MANAGER = ['library_generate_story_guide']
const ADMIN = ['library_generate_story_guide', 'manage_app_settings']

const COUNTS = { people: 29, places: 24, terms: 16, ties: 31, summaries: 14 }

const GUIDE: StoryGuideInfo = {
  builtAt: `${new Date().getFullYear()}-11-09T12:00:00.000Z`,
  models: { fast: { connectionId: 1, model: 'gpt-6-luna' }, careful: { connectionId: 1, model: 'gpt-6.1-terra' } },
  coverage: 1,
  format: 1,
  outdated: false,
  modelsChanged: false,
}

function status(overrides: Partial<StoryGuideStatus> = {}): StoryGuideStatus {
  return {
    fileId: 812,
    textKey: 'a'.repeat(64),
    canManage: true,
    build: { allowed: true },
    guide: null,
    job: null,
    estimate: { words: 98_000, minutes: 6, cost: 0.1 },
    ...overrides,
  }
}

/** The status the server answers a manager without the settings permission: no dollars. */
function withoutCost(value: StoryGuideStatus): StoryGuideStatus {
  const next = structuredClone(value)
  if (next.estimate) delete next.estimate.cost
  if (next.updateEstimate) delete next.updateEstimate.cost
  return next
}

const stubs = {
  DropdownMenu: { template: '<div data-testid="menu-root"><slot /></div>' },
  DropdownMenuTrigger: { template: '<div><slot /></div>' },
  DropdownMenuContent: { template: '<div data-testid="menu-items"><slot /></div>' },
  DropdownMenuItem: { emits: ['select'], template: '<button type="button" role="menuitem" @click="$emit(\'select\')"><slot /></button>' },
  DropdownMenuLabel: { template: '<div><slot /></div>' },
  DropdownMenuSeparator: { template: '<hr>' },
  RouterLink: { props: ['to'], template: '<a :data-to="to.name"><slot /></a>' },
}

async function mountCard(value: StoryGuideStatus | null, permissions: string[] = ADMIN) {
  mocks.permissions = new Set(permissions)
  if (value) vi.mocked(storyGuideApi.getStoryGuideStatus).mockResolvedValue({ kind: 'fresh', status: value, etag: '"e"' })
  const wrapper = mount(StoryGuideCard, { props: { bookId: 7, bookTitle: 'Emma' }, attachTo: document.body, global: { stubs } })
  await flushPromises()
  return wrapper
}

function menuItems(wrapper: Awaited<ReturnType<typeof mountCard>>): string[] {
  return wrapper.findAll('[role="menuitem"]').map((item) => item.text())
}

function dialog(): HTMLElement | null {
  return document.body.querySelector('[data-testid="story-guide-confirmation"]')
}

function choose(label: string) {
  const button = [...(dialog()?.querySelectorAll('button') ?? [])].find((element) => element.textContent?.trim() === label)
  if (!button) throw new Error(`No dialog button "${label}"`)
  button.click()
}

async function openFromMenu(wrapper: Awaited<ReturnType<typeof mountCard>>, label: string) {
  const item = wrapper.findAll('[role="menuitem"]').find((element) => element.text() === label)
  if (!item) throw new Error(`No menu item "${label}"`)
  await item.trigger('click')
  await flushPromises()
}

describe('StoryGuideCard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.features = ['story-guides']
    mocks.storyGuides = { building: true, served: true }
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  describe('by role', () => {
    it('shows a reader what the guide holds, with a button for what it is for and no menu', async () => {
      const reading = status({
        canManage: false,
        build: { allowed: false },
        estimate: undefined,
        guide: { ...GUIDE, models: undefined, counts: COUNTS },
      })
      const wrapper = await mountCard(reading, [])
      expect(storyGuideApi.getStoryGuideStatus).toHaveBeenCalledOnce()
      expect(wrapper.get('h3').text()).toBe('Story guide')
      expect(wrapper.get('[data-testid="story-guide-ready"]').text()).toBe('Ready in the apps')
      expect(wrapper.findAll('[data-testid="story-guide-counts"] li').map((item) => item.findAll('span').map((part) => part.text()))).toEqual([
        ['29', 'People'],
        ['24', 'Places'],
        ['16', 'Terms'],
        ['31', 'Ties'],
        ['14', 'Summaries'],
      ])
      expect(wrapper.get('[data-testid="story-guide-info"]').attributes('aria-label')).toBe('How the story guide works in the apps')
      expect(wrapper.find('[data-testid="story-guide-menu"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="story-guide-built"]').exists()).toBe(false)
      expect(wrapper.text()).not.toMatch(/gpt-|Built|Rebuild|Delete/)
    })

    it('shows a reader a guide on its way, and nothing about how far it has got', async () => {
      const wrapper = await mountCard(
        status({ canManage: false, build: { allowed: false }, estimate: undefined, job: { kind: 'build', state: 'running' } }),
        [],
      )
      expect(wrapper.get('[data-testid="story-guide-reader-building"]').text()).toContain('Building the story guide')
      expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="story-guide-menu"]').exists()).toBe(false)
    })

    it('shows a reader nothing for a book with no guide, and asks nothing of a server that has none', async () => {
      const without = await mountCard(status({ canManage: false, build: { allowed: false }, estimate: undefined }), [])
      expect(without.find('[data-testid="story-guide-card"]').exists()).toBe(false)
      without.unmount()
      vi.mocked(storyGuideApi.getStoryGuideStatus).mockClear()
      mocks.storyGuides = { building: true, served: false }
      const none = await mountCard(null, [])
      expect(storyGuideApi.getStoryGuideStatus).not.toHaveBeenCalled()
      expect(none.find('[data-testid="story-guide-card"]').exists()).toBe(false)
    })

    it('gives an account the server says cannot manage guides the reader card, whatever permission it holds', async () => {
      const wrapper = await mountCard(status({ canManage: false, build: { allowed: false }, guide: { ...GUIDE, counts: COUNTS } }), MANAGER)
      expect(wrapper.find('[data-testid="story-guide-info"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="story-guide-menu"]').exists()).toBe(false)
    })

    it('shows nothing on a server without story guides', async () => {
      mocks.features = []
      mocks.storyGuides = null
      const wrapper = await mountCard(null)
      expect(storyGuideApi.getStoryGuideStatus).not.toHaveBeenCalled()
      expect(wrapper.html()).toBe('<!--v-if-->')
    })

    it('gives admins dollars and the settings link, and other managers neither', async () => {
      const paused = status({ job: { kind: 'build', state: 'paused', reason: 'budget' } })
      const admin = await mountCard(paused, ADMIN)
      expect(admin.find('[data-testid="story-guide-settings-hint"] a').attributes('data-to')).toBe('settings-admin-ai')
      admin.unmount()

      const manager = await mountCard(withoutCost(paused), MANAGER)
      expect(manager.find('[data-testid="story-guide-settings-hint"]').exists()).toBe(false)
      expect(manager.text()).toContain("Paused: this month's AI budget is used up.")
      manager.unmount()

      const adminCard = await mountCard(status(), ADMIN)
      expect(adminCard.find('[data-testid="story-guide-estimate"]').text()).toBe('About 6 minutes and $0.10')
      adminCard.unmount()

      const managerCard = await mountCard(withoutCost(status()), MANAGER)
      expect(managerCard.find('[data-testid="story-guide-estimate"]').text()).toBe('About 6 minutes')
    })
  })

  describe('states', () => {
    it('not built: the web card body, Build and its estimate, and Build in the menu', async () => {
      const wrapper = await mountCard(status())
      expect(wrapper.find('h3').text()).toBe('Story guide')
      expect(wrapper.find('[data-testid="story-guide-build-card"]').text()).toContain('Powers Constellations in the BookOrbit apps.')
      expect(wrapper.find('[data-testid="story-guide-build"]').text()).toBe('Build')
      expect(menuItems(wrapper)).toEqual(['Build story guide'])
      expect(wrapper.find('[data-testid="story-guide-built"]').exists()).toBe(false)
    })

    it('checking: says so, with no menu', async () => {
      const wrapper = await mountCard(status({ build: { allowed: false, reason: 'checking' }, estimate: undefined }))
      expect(wrapper.text()).toContain('Checking this book')
      expect(wrapper.find('[data-testid="story-guide-menu"]').exists()).toBe(false)
    })

    it('waiting: the books ahead, and Cancel build in the menu', async () => {
      const wrapper = await mountCard(status({ job: { kind: 'build', state: 'queued', position: 3 } }))
      const row = wrapper.find('[data-testid="story-guide-waiting"]')
      expect(row.findAll('p').map((line) => line.text())).toEqual(['Story guide waiting to start', '2 books ahead'])
      expect(menuItems(wrapper)).toEqual(['Cancel build'])
    })

    it('building: the phase, the time left and a progress bar', async () => {
      const wrapper = await mountCard(status({ job: { kind: 'build', state: 'running', phase: 'lines', done: 11, total: 34, minutesLeft: 1 } }))
      const row = wrapper.find('[data-testid="story-guide-progress"]')
      expect(row.text()).toContain('Writing descriptions, chapter 12 of 34')
      expect(row.text()).toContain('About 1 minute left')
      expect(row.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('32')
      expect(menuItems(wrapper)).toEqual(['Cancel build'])
    })

    it('building: a bar for the current step and one for the whole build', async () => {
      const wrapper = await mountCard(
        status({ job: { kind: 'build', state: 'running', phase: 'names', done: 30, total: 120, overall: 0.125, minutesLeft: 20 } }),
      )
      const bars = wrapper.find('[data-testid="story-guide-bars"]')
      expect(bars.text()).toContain('This step')
      expect(bars.text()).toContain('Overall')
      const step = bars.find('[data-testid="story-guide-step-bar"]')
      expect(step.attributes('aria-valuenow')).toBe('25')
      expect(step.attributes('aria-label')).toBe('This step: Finding names')
      const overall = bars.find('[data-testid="story-guide-overall-bar"]')
      expect(overall.attributes('aria-valuenow')).toBe('13')
      expect(overall.attributes('aria-label')).toBe('Overall progress')
    })

    it('building: only the overall bar while the step has no count yet', async () => {
      const wrapper = await mountCard(status({ job: { kind: 'build', state: 'running', phase: 'text', overall: 0, minutesLeft: null } }))
      expect(wrapper.find('[data-testid="story-guide-step-bar"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="story-guide-overall-bar"]').attributes('aria-valuenow')).toBe('0')
    })

    it('rebuilding beside the guide: its own title, and the guide still deletable', async () => {
      const wrapper = await mountCard(
        status({ guide: GUIDE, job: { kind: 'rebuild', state: 'running', phase: 'ties', done: 4, total: 8, minutesLeft: 2 } }),
      )
      expect(wrapper.find('[data-testid="story-guide-progress"]').text()).toContain('Rebuilding the story guide')
      expect(menuItems(wrapper)).toEqual(['How it works in the apps', 'Cancel build', 'Delete story guide', 'Build report'])
      expect(wrapper.find('[data-testid="story-guide-built"]').text()).toBe('Built Nov 9')
    })

    it('built: ready in the apps, what it holds and the date, with model details and actions in the menu', async () => {
      const wrapper = await mountCard(status({ guide: { ...GUIDE, counts: COUNTS } }))
      expect(wrapper.get('[data-testid="story-guide-ready"]').text()).toBe('Ready in the apps')
      expect(wrapper.get('[data-testid="story-guide-built"]').text()).toBe('Built Nov 9')
      expect(wrapper.get('[data-testid="story-guide-counts"]').attributes('aria-label')).toBe('What this guide holds')
      const models = wrapper.get('[data-testid="menu-items"]').get('[data-testid="story-guide-models"]')
      expect(models.attributes('aria-label')).toBe('Models')
      expect(models.findAll('li').map((item) => item.text())).toEqual(['gpt-6-luna', 'gpt-6.1-terra'])
      expect(menuItems(wrapper)).toEqual(['How it works in the apps', 'Rebuild from scratch', 'Delete story guide', 'Build report'])
      expect(wrapper.find('[data-testid="story-guide-info"]').exists()).toBe(false)
    })

    it('says what it holds in full on hover, and leaves out a kind it holds none of', async () => {
      const wrapper = await mountCard(status({ guide: { ...GUIDE, counts: { people: 16, places: 3, terms: 14, ties: 0, summaries: 0 } } }))
      const items = wrapper.findAll('[data-testid="story-guide-counts"] li')
      expect(items.map((item) => item.attributes('title'))).toEqual(['16 people', '3 places', '14 terms'])
      expect(wrapper.find('[data-kind="ties"]').exists()).toBe(false)
    })

    it('draws no counts for a guide from a server that does not say, and the rest of the card as before', async () => {
      const wrapper = await mountCard(status({ guide: GUIDE }))
      expect(wrapper.find('[data-testid="story-guide-counts"]').exists()).toBe(false)
      expect(wrapper.get('[data-testid="story-guide-ready"]').text()).toBe('Ready in the apps')
    })

    it('opens what the guide does in the apps from the menu, with the date and what the guide covers', async () => {
      const wrapper = await mountCard(status({ guide: { ...GUIDE, coverage: 0.92, counts: COUNTS } }))
      await openFromMenu(wrapper, 'How it works in the apps')
      const opened = document.body.querySelector('[data-testid="story-guide-dialog"]')
      expect(opened?.textContent).toContain('Story guide in the apps')
      expect(opened?.textContent).toContain('Emma · Covers 92% of the book · Built Nov 9')
      expect(opened?.textContent).toContain('Everyone in the book, only as far as you have read.')
      expect(document.body.querySelector('[data-testid="story-guide-how-key"]')?.textContent).toContain('29')
      expect(document.body.querySelector('[data-testid="story-guide-app-store"]')?.getAttribute('href')).toBe(
        'https://apps.apple.com/app/id6811807346',
      )
    })

    it("opens the same dialog from a reader's info button", async () => {
      const wrapper = await mountCard(
        status({ canManage: false, build: { allowed: false }, estimate: undefined, guide: { ...GUIDE, counts: COUNTS } }),
        [],
      )
      await wrapper.get('[data-testid="story-guide-info"]').trigger('click')
      await flushPromises()
      expect(document.body.querySelector('[data-testid="story-guide-dialog"]')?.textContent).toContain('Story guide in the apps')
    })

    it('opens it from the link on the card of a book with no guide, which says what the cost buys', async () => {
      const wrapper = await mountCard(status())
      await wrapper.get('[data-testid="story-guide-how-link"]').trigger('click')
      await flushPromises()
      expect(document.body.querySelector('[data-testid="story-guide-dialog"]')?.textContent).toContain('Story guide in the apps')
    })

    it('opens the build report from the menu: each model with its slot, role, tries and cost, and the runs it took', async () => {
      vi.mocked(reportApi.getStoryGuideBuildReport).mockResolvedValue({
        report: {
          builtAt: GUIDE.builtAt,
          runs: [
            { kind: 'build', status: 'failed', startedAt: '2026-12-07T10:00:00.000Z', finishedAt: '2026-12-07T10:30:00.000Z', cost: 0.9 },
            { kind: 'build', status: 'completed', startedAt: '2026-12-07T11:00:00.000Z', finishedAt: '2026-12-07T12:00:00.000Z', cost: 1.5 },
          ],
          models: [
            { slot: 'fast', model: 'cheap/flash', role: 'main', tries: 11, failed: 3, inputTokens: 1_200_000, outputTokens: 90_000, cost: 0.5 },
            { slot: 'fast', model: 'steady/mini', role: 'backup-1', tries: 2, failed: 1, inputTokens: 4000, outputTokens: 300, cost: null },
            { slot: 'careful', model: 'smart/pro', role: 'main', tries: 4, failed: 0, inputTokens: 50_000, outputTokens: 5000, cost: 1.9 },
          ],
          tries: 17,
          failed: 4,
          cost: 2.4,
        },
      })
      const wrapper = await mountCard(status({ guide: GUIDE }))
      await openFromMenu(wrapper, 'Build report')
      expect(reportApi.getStoryGuideBuildReport).toHaveBeenCalledWith(7, 812, expect.any(AbortSignal))
      const rows = [...document.body.querySelectorAll('[data-testid="story-guide-report-models"] li')].map((row) =>
        row.textContent?.replace(/\s+/g, ' ').trim(),
      )
      expect(rows).toEqual([
        'Fastmain modelcheap/flash11 tries, 3 failed, 1.2M in, 90K out$0.50',
        'Fastbackup 1steady/mini2 tries, 1 failed, 4K in, 300 outcost unknown',
        'Carefulmain modelsmart/pro4 tries, 0 failed, 50K in, 5K out$1.90',
        'Total17 requests, 4 failed$2.40',
      ])
      expect(document.body.querySelector('[data-testid="story-guide-report-runs"]')?.textContent).toContain('Build, failed')
    })

    it('says when a guide has no build report, and offers the report only to those who see costs and not for an imported guide', async () => {
      vi.mocked(reportApi.getStoryGuideBuildReport).mockResolvedValue({ report: null })
      const wrapper = await mountCard(status({ guide: GUIDE }))
      await openFromMenu(wrapper, 'Build report')
      expect(document.body.querySelector('[data-testid="story-guide-report-none"]')).not.toBeNull()
      expect(menuItems(await mountCard(status({ guide: GUIDE }), MANAGER))).not.toContain('Build report')
      expect(menuItems(await mountCard(status({ guide: { ...GUIDE, origin: 'import' } })))).not.toContain('Build report')
    })

    it('offers to load the build report again when it failed', async () => {
      vi.mocked(reportApi.getStoryGuideBuildReport).mockRejectedValueOnce(new Error('build report 500')).mockResolvedValueOnce({ report: null })
      const wrapper = await mountCard(status({ guide: GUIDE }))
      await openFromMenu(wrapper, 'Build report')
      const retry = document.body.querySelector<HTMLButtonElement>('[data-testid="story-guide-report-retry"]')
      expect(retry).not.toBeNull()
      retry?.click()
      await flushPromises()
      expect(reportApi.getStoryGuideBuildReport).toHaveBeenCalledTimes(2)
      expect(document.body.querySelector('[data-testid="story-guide-report-none"]')).not.toBeNull()
    })

    it('built for another copy: which file, with a link when it is another book', async () => {
      const source = { bookId: 7, fileId: 811, format: 'epub', title: 'Dune' }
      const same = await mountCard(status({ guide: { ...GUIDE, origin: 'copy', source } }))
      expect(same.get('[data-testid="story-guide-from"]').text()).toBe('From another file of this book (EPUB)')
      const other = await mountCard(status({ guide: { ...GUIDE, origin: 'copy', source: { ...source, bookId: 9 } } }))
      expect(other.get('[data-testid="story-guide-from"]').text()).toBe('From your EPUB of Dune')
      expect(other.get('[data-testid="story-guide-from"] a').attributes('data-to')).toBe('book-detail')
      const unknown = await mountCard(status({ guide: { ...GUIDE, origin: 'copy' } }))
      expect(unknown.get('[data-testid="story-guide-from"]').text()).toBe('From another copy of this book')
    })

    it('offered from another copy: what is missing, and an answer either way without asking again', async () => {
      const source = { bookId: 9, fileId: 811, format: 'epub', title: 'Dune' }
      const offered = status({ offer: { source, located: 0.94, gap: true, missing: ['Chapter 4'], skipped: false } })
      const wrapper = await mountCard(offered)
      const offer = wrapper.get('[data-testid="story-guide-offer"]')
      expect(offer.text()).toContain('Your EPUB of Dune has a story guide that fits most of this copy.')
      expect(offer.text()).toContain("This copy doesn't have “Chapter 4”")
      expect(menuItems(wrapper)).toEqual(["Use another copy's guide", 'Build story guide'])
      vi.mocked(storyGuideApi.matchStoryGuide).mockResolvedValue(status({ offer: { ...offered.offer!, skipped: true } }))
      await offer.get('[data-action="skipOffer"]').trigger('click')
      await flushPromises()
      expect(storyGuideApi.matchStoryGuide).toHaveBeenCalledWith(7, 812, false)
      expect(wrapper.find('[data-testid="story-guide-build-card"]').exists()).toBe(true)
      vi.mocked(storyGuideApi.matchStoryGuide).mockResolvedValue(status({ guide: { ...GUIDE, origin: 'copy', source } }))
      await openFromMenu(wrapper, "Use another copy's guide")
      expect(dialog()).toBeNull()
      expect(storyGuideApi.matchStoryGuide).toHaveBeenLastCalledWith(7, 812, true)
      expect(wrapper.find('[data-testid="story-guide-from"]').exists()).toBe(true)
    })

    it('takes a file beside Build, and shows the guide once it is there', async () => {
      mocks.features = ['story-guides', 'story-guide-files']
      const wrapper = await mountCard(status())
      expect(wrapper.find('[data-testid="story-guide-build"]').exists()).toBe(true)
      expect(menuItems(wrapper)).toEqual(['Build story guide', 'Import'])
      await wrapper.get('[data-testid="story-guide-import"]').trigger('click')
      await flushPromises()
      const sheet = document.body.querySelector<HTMLElement>('[data-testid="story-guide-dialog"]')!
      expect(sheet.textContent).toContain('Emma')
      expect(document.activeElement?.getAttribute('data-testid')).toBe('story-guide-import-dropzone')

      const facts = { builtAt: GUIDE.builtAt, models: ['m'], people: 2, places: 1, terms: 0, ties: 0, summaries: 0, fixes: 0 }
      vi.mocked(filesApi.sendStoryGuideFile).mockResolvedValue({
        id: 4,
        fileName: 'emma.storyguide',
        status: 'attached',
        createdAt: GUIDE.builtAt,
        source: null,
        book: { bookId: 7, fileId: 812, title: 'Emma' },
        guide: facts,
      })
      const imported = { ...GUIDE, models: null, origin: 'import' as const, importedAt: GUIDE.builtAt, modelNames: ['gpt-6.1-terra'] }
      vi.mocked(storyGuideApi.getStoryGuideStatus).mockResolvedValue({ kind: 'fresh', status: status({ guide: imported }), etag: '"f"' })
      const input = sheet.querySelector<HTMLInputElement>('[data-testid="story-guide-import-input"]')!
      Object.defineProperty(input, 'files', { value: [new File(['x'], 'emma.storyguide')] })
      input.dispatchEvent(new Event('change'))
      await flushPromises()
      expect(vi.mocked(filesApi.sendStoryGuideFile).mock.calls[0]!.slice(0, 2)).toEqual([7, 812])
      expect(document.body.querySelector('[data-testid="story-guide-dialog"]')).toBeNull()
      expect(wrapper.get('[data-testid="story-guide-imported"]').text()).toBe('Imported Nov 9')
      expect(wrapper.get('[data-testid="story-guide-models"]').text()).toBe('gpt-6.1-terra')
      expect(document.activeElement?.getAttribute('data-testid')).toBe('story-guide-menu')
    })

    it('no guide and none to be built here: what the server can do instead, with the settings link for admins', async () => {
      mocks.features = ['story-guides', 'story-guide-files']
      mocks.storyGuides = { building: false, served: false }
      const off = status({ build: { allowed: false, reason: 'off' }, estimate: undefined })
      const wrapper = await mountCard(off)
      const card = wrapper.get('[data-testid="story-guide-import-card"]')
      expect(card.text()).toContain("This server can't build one now, but it can use one from another server.")
      expect(card.get('a').attributes('data-to')).toBe('settings-admin-ai')
      expect(card.findAll('button').map((button) => button.text())).toEqual(['Import'])
      expect((await mountCard(off, MANAGER)).find('[data-testid="story-guide-import-card"] a').exists()).toBe(false)
    })

    it('an imported guide waits for a choice: opens it', async () => {
      mocks.features = ['story-guides', 'story-guide-files']
      vi.mocked(filesApi.getStoryGuideImport).mockReturnValue(new Promise(() => undefined))
      const wrapper = await mountCard(status({ guide: GUIDE, pendingImport: { id: 4, status: 'choose', fileName: 'a' } }))
      const row = wrapper.get('[data-testid="story-guide-pending-import"]')
      expect(row.text()).toContain('An imported guide is waiting for a choice.')
      await row.get('button').trigger('click')
      await vi.waitFor(() => expect(filesApi.getStoryGuideImport).toHaveBeenCalledExactlyOnceWith(4))
      expect(document.body.querySelector('[data-testid="story-guide-dialog"]')?.textContent).toContain('Loading...')
      const checking = await mountCard(status({ pendingImport: { id: 5, status: 'checking', fileName: 'a' } }))
      expect(checking.get('[data-testid="story-guide-pending-import"]').text()).toBe('Checking the imported guide')
    })

    it('imported over another guide: puts that one back', async () => {
      mocks.features = ['story-guides', 'story-guide-files']
      const until = `${new Date().getFullYear()}-12-30T12:00:00.000Z`
      const previous = { tag: 'b'.repeat(64), imported: false, builtAt: GUIDE.builtAt, until }
      const imported = { ...GUIDE, models: null, origin: 'import' as const, importedAt: GUIDE.builtAt, modelNames: [] }
      const wrapper = await mountCard(status({ guide: imported, previous }))
      expect(wrapper.get('[data-testid="story-guide-previous"]').text()).toContain('The earlier guide is kept until Dec 30.')
      expect(wrapper.get('[data-testid="story-guide-built"]').text()).toBe('Built Nov 9 Imported Nov 9')
      vi.mocked(filesApi.restoreStoryGuide).mockResolvedValue(status({ guide: GUIDE }))
      await wrapper.get('[data-action="restore"]').trigger('click')
      await flushPromises()
      expect(filesApi.restoreStoryGuide).toHaveBeenCalledExactlyOnceWith(7, 812, previous.tag)
      expect(wrapper.find('[data-testid="story-guide-previous"]').exists()).toBe(false)
    })

    it('opens the export from the menu', async () => {
      mocks.features = ['story-guides', 'story-guide-files']
      vi.mocked(filesApi.getStoryGuideExport).mockReturnValue(new Promise(() => undefined))
      const wrapper = await mountCard(status({ guide: GUIDE }))
      expect(menuItems(wrapper)).toEqual([
        'How it works in the apps',
        'Rebuild from scratch',
        'Export',
        'Publish to Guide Hub…',
        'Import',
        'Delete story guide',
        'Build report',
      ])
      await openFromMenu(wrapper, 'Export')
      expect(filesApi.getStoryGuideExport).toHaveBeenCalledExactlyOnceWith(7, 812)
      expect(document.body.querySelector('[data-testid="story-guide-dialog"]')?.textContent).toContain('Export story guide')
    })

    it('offers to publish a guide built here from the menu, but not one that came from an imported file', async () => {
      mocks.features = ['story-guides', 'story-guide-files']
      const built = await mountCard(status({ guide: GUIDE }))
      expect(menuItems(built)).toContain('Publish to Guide Hub…')
      expect(built.find('[data-testid="story-guide-publication"]').exists()).toBe(false)
      built.unmount()
      const imported = { ...GUIDE, models: null, origin: 'import' as const, importedAt: GUIDE.builtAt, modelNames: ['gpt-6.1-terra'] }
      expect(menuItems(await mountCard(status({ guide: imported })))).not.toContain('Publish to Guide Hub…')
    })

    it('opens the publish dialog from the menu, saying what leaves the server and who it is published as', async () => {
      mocks.features = ['story-guides', 'story-guide-files']
      const wrapper = await mountCard(status({ guide: { ...GUIDE, counts: COUNTS } }))
      await openFromMenu(wrapper, 'Publish to Guide Hub…')
      const opened = document.body.querySelector('[data-testid="story-guide-publish-dialog"]')
      expect(opened?.textContent).toContain('29 people, 24 places, 16 terms, 31 ties, and 14 chapter summaries')
      expect(opened?.textContent).toContain('No text from the book, no names from this server, no costs')
      expect(opened?.textContent).toContain('Publish publicly as your GitHub user.')
      expect(opened?.textContent).toContain('Published guides are public.')
    })

    it('built over part of the book: the share it covers', async () => {
      const wrapper = await mountCard(status({ guide: { ...GUIDE, coverage: 0.92 } }))
      expect(wrapper.get('[data-testid="story-guide-ready"]').text()).toBe('Ready · 92% of the book')
      expect(wrapper.get('[data-testid="story-guide-built"]').text()).toBe('Built Nov 9')
    })

    it('outdated: the update row, and Update first in the menu', async () => {
      const wrapper = await mountCard(status({ guide: { ...GUIDE, outdated: true }, updateEstimate: { minutes: 2, cost: 0.03 } }))
      expect(wrapper.find('[data-testid="story-guide-update"]').text()).toContain('An improved story guide is available')
      expect(menuItems(wrapper)).toEqual([
        'How it works in the apps',
        'Update story guide',
        'Rebuild from scratch',
        'Delete story guide',
        'Build report',
      ])
    })

    it('paused over the estimate: Continue and Cancel build on the row and in the menu', async () => {
      const wrapper = await mountCard(status({ job: { kind: 'build', state: 'paused', reason: 'over-estimate' } }))
      const notice = wrapper.find('[data-testid="story-guide-notice"]')
      expect(notice.text()).toContain('Paused: this build is costing more than expected.')
      expect(notice.findAll('button').map((button) => button.text())).toEqual(['Continue', 'Cancel build'])
      expect(menuItems(wrapper)).toEqual(['Continue', 'Cancel build'])
    })

    it('failed: the reason, the settings link for admins, Try again and Dismiss', async () => {
      const wrapper = await mountCard(status({ job: { kind: 'build', state: 'failed', reason: 'low-coverage' } }))
      const notice = wrapper.find('[data-testid="story-guide-notice"]')
      expect(notice.text()).toContain('The AI provider refused too much of this book. A different model may work.')
      expect(notice.text()).toContain("Change this in the server's AI settings.")
      expect(notice.findAll('button').map((button) => button.text())).toEqual(['Try again', 'Dismiss'])
      expect(menuItems(wrapper)).toEqual(['Try again', 'Dismiss'])
    })

    it.each([
      ['too-short', 'This book is too short for a story guide.'],
      ['too-long', "This book is longer than this server's limit of 250,000 words."],
      ['off', 'Story guides are turned off on this server.'],
    ] as const)('not available (%s): the reason, with no actions and no menu', async (reason, sentence) => {
      const wrapper = await mountCard(status({ build: { allowed: false, reason, limit: 250_000 }, estimate: undefined }))
      expect(wrapper.find('[data-testid="story-guide-notice"]').text()).toContain(sentence)
      expect(wrapper.find('[data-testid="story-guide-notice"] button').exists()).toBe(false)
      expect(wrapper.find('[data-testid="story-guide-menu"]').exists()).toBe(false)
    })

    it('not available (no-text-file): nothing at all', async () => {
      const wrapper = await mountCard(status({ build: { allowed: false, reason: 'no-text-file' }, estimate: undefined }))
      expect(wrapper.find('[data-testid="story-guide-card"]').exists()).toBe(false)
    })

    const languageCases: [{ language?: string; languages?: string[] }, string][] = [
      [{ language: 'pt', languages: ['en', 'es'] }, 'This book is in Portuguese. Story guides support books in English and Spanish.'],
      [{ languages: ['en', 'es'] }, "Story guides support books in English and Spanish. This book's language isn't one of them yet."],
      [{}, "Story guides don't support this book's language yet."],
    ]
    it.each(languageCases)('not available (language %j): says which languages work, with no actions and no menu', async (detail, sentence) => {
      const wrapper = await mountCard(status({ build: { allowed: false, reason: 'language', ...detail }, estimate: undefined }))
      expect(wrapper.find('[data-testid="story-guide-notice"]').text()).toContain(sentence)
      expect(wrapper.find('[data-testid="story-guide-notice"] button').exists()).toBe(false)
      expect(wrapper.find('[data-testid="story-guide-menu"]').exists()).toBe(false)
    })
  })

  describe('confirmations', () => {
    it('Build asks first, then sends the build', async () => {
      vi.mocked(storyGuideApi.buildStoryGuide).mockResolvedValue(status({ job: { kind: 'build', state: 'queued', position: 1 } }))
      const wrapper = await mountCard(status())
      await wrapper.find('[data-testid="story-guide-build"]').trigger('click')
      await flushPromises()
      expect(dialog()?.textContent).toContain('Build a story guide?')
      expect(dialog()?.querySelector('[data-testid="story-guide-confirmation-estimate"]')?.textContent?.trim()).toBe('About 6 minutes and $0.10.')
      expect(storyGuideApi.buildStoryGuide).not.toHaveBeenCalled()
      choose('Build')
      await flushPromises()
      expect(storyGuideApi.buildStoryGuide).toHaveBeenCalledWith(7, 812, 'build')
      expect(dialog()).toBeNull()
      expect(wrapper.find('[data-testid="story-guide-waiting"]').exists()).toBe(true)
    })

    it('Check shows a guide already on BookOrbit Guides, and Build then asks for Build anyway', async () => {
      vi.mocked(hubLookupApi.getStoryGuideHubLookup).mockResolvedValueOnce({
        state: 'found',
        matches: [
          {
            id: 'abcdefghij',
            title: 'Emma',
            authors: ['Jane Austen'],
            series: null,
            language: 'en',
            coverage: 100,
            guides: 2,
            confirmations: 0,
            url: 'https://guides.bookorbit.app/books/abcdefghij',
          },
        ],
        searchUrl: 'https://guides.bookorbit.app/search?q=Emma',
      })
      vi.mocked(storyGuideApi.buildStoryGuide).mockResolvedValue(status({ job: { kind: 'build', state: 'queued', position: 1 } }))
      const wrapper = await mountCard(status())
      expect(hubLookupApi.getStoryGuideHubLookup).not.toHaveBeenCalled()
      await wrapper.find('[data-testid="story-guide-hub-check"]').trigger('click')
      await flushPromises()
      expect(hubLookupApi.getStoryGuideHubLookup).toHaveBeenCalledWith(7, expect.any(AbortSignal))
      expect(wrapper.find('[data-testid="story-guide-hub-match"]').text()).toContain('Not confirmed yet')
      expect(wrapper.find('[data-testid="story-guide-hub-match"]').text()).toContain('2 guides')

      await wrapper.find('[data-testid="story-guide-build"]').trigger('click')
      await flushPromises()
      expect(() => choose('Build')).toThrow('No dialog button "Build"')
      choose('Build anyway')
      await flushPromises()
      expect(storyGuideApi.buildStoryGuide).toHaveBeenCalledWith(7, 812, 'build')
    })

    it('Build waits for a Check that is still looking', async () => {
      let answer: (value: Awaited<ReturnType<typeof hubLookupApi.getStoryGuideHubLookup>>) => void = () => {}
      vi.mocked(hubLookupApi.getStoryGuideHubLookup).mockReturnValueOnce(
        new Promise((resolve) => {
          answer = resolve
        }),
      )
      const wrapper = await mountCard(status())
      await wrapper.find('[data-testid="story-guide-hub-check"]').trigger('click')
      await wrapper.find('[data-testid="story-guide-build"]').trigger('click')
      await flushPromises()
      choose('Checking first...')
      await flushPromises()
      expect(storyGuideApi.buildStoryGuide).not.toHaveBeenCalled()
      answer({ state: 'none', matches: [], searchUrl: 'https://guides.bookorbit.app/search?q=Emma' })
      await flushPromises()
      choose('Build')
      await flushPromises()
      expect(storyGuideApi.buildStoryGuide).toHaveBeenCalledWith(7, 812, 'build')
    })

    it('Build asks the usual way when Check was not pressed', async () => {
      const wrapper = await mountCard(status())
      await wrapper.find('[data-testid="story-guide-build"]').trigger('click')
      await flushPromises()
      expect(hubLookupApi.getStoryGuideHubLookup).not.toHaveBeenCalled()
      expect(dialog()?.querySelector('[data-testid="story-guide-hub"]')).toBeNull()
      choose('Cancel')
      await flushPromises()
    })

    it('Import downloaded guide after Check opens the import', async () => {
      vi.mocked(hubLookupApi.getStoryGuideHubLookup).mockResolvedValueOnce({
        state: 'found',
        matches: [
          {
            id: 'abcdefghij',
            title: 'Emma',
            authors: [],
            series: null,
            language: 'en',
            coverage: 90,
            guides: 1,
            confirmations: 1,
            url: 'https://guides.bookorbit.app/books/abcdefghij',
          },
        ],
        searchUrl: 'https://guides.bookorbit.app/search?q=Emma',
      })
      mocks.features = ['story-guides', 'story-guide-files']
      const wrapper = await mountCard(status())
      await wrapper.find('[data-testid="story-guide-hub-check"]').trigger('click')
      await flushPromises()
      await wrapper.find('[data-testid="story-guide-hub-import"]').trigger('click')
      await flushPromises()
      expect(document.body.querySelector('[data-testid="story-guide-dialog"]')?.textContent).toContain('Emma')
    })

    it('Cancel in a confirmation sends nothing', async () => {
      const wrapper = await mountCard(status())
      await openFromMenu(wrapper, 'Build story guide')
      choose('Cancel')
      await flushPromises()
      expect(dialog()).toBeNull()
      expect(storyGuideApi.buildStoryGuide).not.toHaveBeenCalled()
    })

    it('Update asks with the update estimate, from the row and from the menu', async () => {
      vi.mocked(storyGuideApi.buildStoryGuide).mockResolvedValue(status({ guide: GUIDE, job: { kind: 'update', state: 'queued', position: 1 } }))
      const wrapper = await mountCard(status({ guide: { ...GUIDE, outdated: true }, updateEstimate: { minutes: 2, cost: 0.03 } }))
      await wrapper.find('[data-testid="story-guide-update"] button').trigger('click')
      await flushPromises()
      expect(dialog()?.textContent).toContain('Update the story guide?')
      expect(dialog()?.textContent).toContain('About 2 minutes and $0.03.')
      choose('Cancel')
      await flushPromises()
      await openFromMenu(wrapper, 'Update story guide')
      choose('Update')
      await flushPromises()
      expect(storyGuideApi.buildStoryGuide).toHaveBeenCalledWith(7, 812, 'update')
    })

    it('Rebuild asks first, then sends a rebuild', async () => {
      vi.mocked(storyGuideApi.buildStoryGuide).mockResolvedValue(status({ guide: GUIDE, job: { kind: 'rebuild', state: 'queued', position: 1 } }))
      const wrapper = await mountCard(withoutCost(status({ guide: GUIDE })), MANAGER)
      await openFromMenu(wrapper, 'Rebuild from scratch')
      expect(dialog()?.textContent).toContain('Rebuild the story guide from scratch?')
      expect(dialog()?.textContent).toContain('About 6 minutes.')
      expect(dialog()?.textContent).not.toContain('$')
      choose('Rebuild')
      await flushPromises()
      expect(storyGuideApi.buildStoryGuide).toHaveBeenCalledWith(7, 812, 'rebuild')
    })

    it.each([
      ['Delete guide, keep fixes', 'keep'],
      ['Delete guide and fixes', 'delete'],
    ] as const)('Delete asks about fixes made for everyone: %s', async (label, fixes) => {
      vi.mocked(storyGuideApi.deleteStoryGuide).mockResolvedValue(status())
      const wrapper = await mountCard(status({ guide: GUIDE }))
      await openFromMenu(wrapper, 'Delete story guide')
      expect(dialog()?.textContent).toContain('Delete the story guide?')
      expect(dialog()?.textContent).toContain('Everyone who reads this book loses it.')
      choose(label)
      await flushPromises()
      expect(storyGuideApi.deleteStoryGuide).toHaveBeenCalledWith(7, 812, fixes, 'all')
      expect(wrapper.find('[data-testid="story-guide-build-card"]').exists()).toBe(true)
    })

    it('Delete stacks its three choices, the deletes first and Cancel last', async () => {
      const wrapper = await mountCard(status({ guide: GUIDE }))
      await openFromMenu(wrapper, 'Delete story guide')
      const labels = [...(dialog()?.querySelectorAll('button[data-choice]') ?? [])].map((button) => button.textContent?.trim())
      expect(labels).toEqual(['Delete guide, keep fixes', 'Delete guide and fixes', 'Cancel'])
      expect(document.activeElement?.textContent?.trim()).toBe('Cancel')
    })

    it('Delete on a copy can take it from this copy only', async () => {
      vi.mocked(storyGuideApi.deleteStoryGuide).mockResolvedValue(status())
      const source = { bookId: 7, fileId: 811, format: 'epub', title: 'Dune' }
      const wrapper = await mountCard(status({ guide: { ...GUIDE, origin: 'copy', source, copies: 1 } }))
      await openFromMenu(wrapper, 'Delete story guide')
      expect(dialog()?.textContent).toContain('on this copy and 1 other')
      choose('Remove from this copy only')
      await flushPromises()
      expect(storyGuideApi.deleteStoryGuide).toHaveBeenCalledWith(7, 812, 'keep', 'this')
    })

    it('drops an open confirmation when the page moves to another book', async () => {
      const wrapper = await mountCard(status({ guide: GUIDE }))
      await openFromMenu(wrapper, 'Delete story guide')
      expect(dialog()).not.toBeNull()
      await wrapper.setProps({ bookId: 8 })
      await flushPromises()
      expect(dialog()).toBeNull()
      expect(storyGuideApi.deleteStoryGuide).not.toHaveBeenCalled()
    })

    it('starts Keep building? with no choice focused, since both send something', async () => {
      const wrapper = await mountCard(status({ job: { kind: 'build', state: 'paused', reason: 'over-estimate' } }))
      await wrapper.find('[data-testid="story-guide-notice"] [data-action="keepBuilding"]').trigger('click')
      await flushPromises()
      expect(document.activeElement).toBe(dialog())
    })

    it('hands focus back to the control that asked when the confirmation closes', async () => {
      const wrapper = await mountCard(status())
      const build = wrapper.find('[data-testid="story-guide-build"]')
      await build.trigger('click')
      await flushPromises()
      choose('Cancel')
      await flushPromises()
      expect(document.activeElement).toBe(build.element)

      await openFromMenu(wrapper, 'Build story guide')
      choose('Cancel')
      await flushPromises()
      expect(document.activeElement).toBe(wrapper.find('[data-testid="story-guide-menu"]').element)
    })

    it('Cancel build asks first and can keep building', async () => {
      vi.mocked(storyGuideApi.cancelStoryGuide).mockResolvedValue(status())
      const wrapper = await mountCard(status({ job: { kind: 'build', state: 'running', phase: 'text', done: 1, total: 2, minutesLeft: 4 } }))
      await openFromMenu(wrapper, 'Cancel build')
      expect(dialog()?.textContent).toContain('Cancel the build?')
      expect(dialog()?.textContent).toContain('Work done so far is kept for next time.')
      choose('Keep building')
      await flushPromises()
      expect(storyGuideApi.cancelStoryGuide).not.toHaveBeenCalled()
      await openFromMenu(wrapper, 'Cancel build')
      choose('Cancel build')
      await flushPromises()
      expect(storyGuideApi.cancelStoryGuide).toHaveBeenCalledWith(7, 812)
      expect(wrapper.find('[data-testid="story-guide-build-card"]').exists()).toBe(true)
    })

    it('Continue asks in dollars for admins and in budget terms for other managers', async () => {
      vi.mocked(storyGuideApi.retryStoryGuide).mockResolvedValue(status({ job: { kind: 'build', state: 'running', phase: 'lines' } }))
      const paused = status({ job: { kind: 'build', state: 'paused', reason: 'over-estimate' } })
      const admin = await mountCard(paused, ADMIN)
      await admin.find('[data-testid="story-guide-notice"] [data-action="keepBuilding"]').trigger('click')
      await flushPromises()
      expect(dialog()?.textContent).toContain('This build has cost $0.30, three times the estimate.')
      choose('Continue')
      await flushPromises()
      expect(storyGuideApi.retryStoryGuide).toHaveBeenCalledWith(7, 812)
      admin.unmount()

      const manager = await mountCard(withoutCost(paused), MANAGER)
      await openFromMenu(manager, 'Continue')
      expect(dialog()?.textContent).toContain('This build is using much more of the AI budget than expected.')
    })

    it('Try again and Dismiss go straight through', async () => {
      vi.mocked(storyGuideApi.retryStoryGuide).mockResolvedValue(status({ job: { kind: 'build', state: 'queued', position: 1 } }))
      vi.mocked(storyGuideApi.cancelStoryGuide).mockResolvedValue(status())
      const failed = status({ job: { kind: 'build', state: 'failed', reason: 'error' } })
      const wrapper = await mountCard(failed)
      await wrapper.find('[data-testid="story-guide-notice"] [data-action="retry"]').trigger('click')
      await flushPromises()
      expect(dialog()).toBeNull()
      expect(storyGuideApi.retryStoryGuide).toHaveBeenCalledWith(7, 812)
      wrapper.unmount()

      const again = await mountCard(failed)
      await openFromMenu(again, 'Dismiss')
      expect(dialog()).toBeNull()
      expect(storyGuideApi.cancelStoryGuide).toHaveBeenCalledWith(7, 812)
    })
  })
})
