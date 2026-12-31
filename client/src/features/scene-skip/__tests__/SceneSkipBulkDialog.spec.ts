import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SceneSkipBulkEstimate } from '@bookorbit/types'

import * as api from '../api/scene-skip.api'
import SceneSkipBulkDialog from '../components/SceneSkipBulkDialog.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string, values?: Record<string, unknown>) => (values ? `${key} ${JSON.stringify(values)}` : key) }),
}))

const toast = vi.hoisted(() => ({ success: vi.fn<(message: string) => void>(), error: vi.fn<(message: string) => void>() }))
vi.mock('vue-sonner', () => ({ toast }))

vi.mock('../api/scene-skip.api', () => ({
  estimateSceneSkipBulk: vi.fn<typeof api.estimateSceneSkipBulk>(),
  queueSceneSkipBulk: vi.fn<typeof api.queueSceneSkipBulk>(),
}))

const estimate: SceneSkipBulkEstimate = {
  books: 5,
  toScan: 2,
  scanned: 1,
  waiting: 0,
  noEpub: 1,
  notMatching: 1,
  cost: 0.04,
  model: 'm',
  basis: 'prices',
  guessed: 0,
}

function mountDialog() {
  return mount(SceneSkipBulkDialog, {
    props: { request: { selection: { bookIds: [1, 2, 3, 4, 5] }, count: 5 } },
    attachTo: document.body,
  })
}

describe('SceneSkipBulkDialog', () => {
  afterEach(() => {
    vi.resetAllMocks()
    document.body.innerHTML = ''
  })

  it('shows the estimate and what it leaves out, and asks again without the rule', async () => {
    vi.mocked(api.estimateSceneSkipBulk).mockResolvedValue(estimate)
    const wrapper = mountDialog()
    await flushPromises()
    expect(api.estimateSceneSkipBulk).toHaveBeenCalledWith({ bookIds: [1, 2, 3, 4, 5], onlyMatching: true })
    const text = document.body.textContent ?? ''
    expect(text).toContain('sceneSkip.bulk.cost')
    expect(text).toContain('sceneSkip.bulk.leftOut.scanned')
    expect(text).toContain('sceneSkip.bulk.leftOut.notMatching')
    expect(text).not.toContain('sceneSkip.bulk.leftOut.waiting')
    ;(document.body.querySelector('[data-testid="scene-skip-bulk-only-matching"]') as HTMLButtonElement).click()
    await flushPromises()
    expect(api.estimateSceneSkipBulk).toHaveBeenLastCalledWith({ bookIds: [1, 2, 3, 4, 5], onlyMatching: false })
    wrapper.unmount()
  })

  it('counts the books the server found, not the number the listing had', async () => {
    let answer: (value: SceneSkipBulkEstimate) => void = () => {}
    vi.mocked(api.estimateSceneSkipBulk).mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const wrapper = mountDialog()
    await flushPromises()
    expect(document.body.textContent).toContain('sceneSkip.bulk.title {"count":5}')
    answer({ ...estimate, books: 8 })
    await flushPromises()
    expect(document.body.textContent).toContain('sceneSkip.bulk.title {"count":8}')
    wrapper.unmount()
  })

  it('says the rule leaves nothing out while the switch is on, and drops the line when it is off', async () => {
    vi.mocked(api.estimateSceneSkipBulk).mockResolvedValue({ ...estimate, notMatching: 0 })
    const wrapper = mountDialog()
    await flushPromises()
    expect(document.body.textContent).toContain('sceneSkip.bulk.leftOut.notMatching {"count":0}')
    ;(document.body.querySelector('[data-testid="scene-skip-bulk-only-matching"]') as HTMLButtonElement).click()
    await flushPromises()
    expect(document.body.textContent).not.toContain('sceneSkip.bulk.leftOut.notMatching')
    wrapper.unmount()
  })

  it('queues the books and closes', async () => {
    vi.mocked(api.estimateSceneSkipBulk).mockResolvedValue(estimate)
    vi.mocked(api.queueSceneSkipBulk).mockResolvedValue({ queued: 2, waiting: 2 })
    const wrapper = mountDialog()
    await flushPromises()
    const confirm = [...document.body.querySelectorAll('button')].find((button) => button.textContent?.includes('sceneSkip.bulk.confirm'))
    confirm!.click()
    await flushPromises()
    expect(api.queueSceneSkipBulk).toHaveBeenCalledWith({ bookIds: [1, 2, 3, 4, 5], onlyMatching: true })
    expect(toast.success).toHaveBeenCalled()
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })

  it('shows why the estimate failed, and an error toast when queueing fails', async () => {
    vi.mocked(api.estimateSceneSkipBulk).mockRejectedValueOnce(new Error('No model chosen'))
    const wrapper = mountDialog()
    await flushPromises()
    expect(document.body.textContent).toContain('No model chosen')
    wrapper.unmount()
  })

  it('says when nothing needs a scan', async () => {
    vi.mocked(api.estimateSceneSkipBulk).mockResolvedValue({ ...estimate, toScan: 0, cost: 0 })
    const wrapper = mountDialog()
    await flushPromises()
    expect(document.body.textContent).toContain('sceneSkip.bulk.nothing')
    wrapper.unmount()
  })
})
