import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BulkSetExplicitResult, ExplicitListCheckResult } from '@bookorbit/types'

import ExplicitListView from '../views/ExplicitListView.vue'

const api = vi.hoisted(() => ({
  checkExplicitList: vi.fn<(ids: number[]) => Promise<ExplicitListCheckResult>>(),
  markBooksExplicit: vi.fn<(ids: number[]) => Promise<BulkSetExplicitResult>>(),
}))

vi.mock('../../api/explicit-list', () => api)
vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key) }),
}))

const REVIEW = ['Category,Confidence,Title,BookId', 'Explicit,High,A,1', 'Explicit,High,B,2', 'Explicit,Lower,C,3', 'None known,,D,4'].join('\n')

function mountView() {
  return mount(ExplicitListView, { global: { stubs: { 'router-link': { template: '<a><slot /></a>' } } } })
}

async function chooseFile(wrapper: ReturnType<typeof mountView>, text: string, name = 'review.csv') {
  const input = wrapper.get<HTMLInputElement>('[data-testid="explicit-list-file"]')
  const file = new File([text], name, { type: 'text/csv' })
  Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
  await input.trigger('change')
  await flushPromises()
}

describe('ExplicitListView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('ticks only the confirmed explicit group of the review, then checks and marks those books', async () => {
    api.checkExplicitList.mockResolvedValue({
      found: [
        { bookId: 1, title: 'Alpha', explicit: false },
        { bookId: 2, title: 'Beta', explicit: true },
      ],
      missing: [],
    })
    api.markBooksExplicit.mockResolvedValue({ changed: 1 })
    const wrapper = mountView()

    await chooseFile(wrapper, REVIEW)
    const boxes = wrapper.findAll<HTMLInputElement>('[data-testid="explicit-list-groups"] input[type="checkbox"]')
    expect(boxes.map((box) => box.element.checked)).toEqual([true, false, false])
    expect(wrapper.get('[data-testid="explicit-list-chosen"]').text()).toContain('"count":2')

    await wrapper.get('[data-testid="explicit-list-check"]').trigger('click')
    await flushPromises()
    expect(api.checkExplicitList).toHaveBeenCalledWith([1, 2])
    expect(wrapper.get('[data-testid="explicit-list-to-mark"]').text()).toContain('"count":1')
    expect(wrapper.get('[data-testid="explicit-list-preview"]').text()).toContain('Alpha')

    await wrapper.get('[data-testid="explicit-list-mark"]').trigger('click')
    await flushPromises()
    expect(api.markBooksExplicit).toHaveBeenCalledWith([1])
    expect(wrapper.get('[data-testid="explicit-list-done"]').text()).toContain('"count":1')
  })

  it('adds a group when its box is ticked', async () => {
    const wrapper = mountView()
    await chooseFile(wrapper, REVIEW)
    await wrapper.findAll('[data-testid="explicit-list-groups"] input[type="checkbox"]')[1].trigger('change')
    expect(wrapper.get('[data-testid="explicit-list-chosen"]').text()).toContain('"count":3')
  })

  it('checks pasted ids, counting the ones it could not find', async () => {
    api.checkExplicitList.mockResolvedValue({ found: [{ bookId: 7, title: null, explicit: false }], missing: [9] })
    const wrapper = mountView()
    await wrapper.get('[data-testid="explicit-list-paste"]').setValue('7, 9')
    await wrapper.get('[data-testid="explicit-list-check"]').trigger('click')
    await flushPromises()
    expect(api.checkExplicitList).toHaveBeenCalledWith([7, 9])
    expect(wrapper.get('[data-testid="explicit-list-missing"]').text()).toContain('"count":1')
    expect(wrapper.get('[data-testid="explicit-list-preview"]').text()).toContain('tools.explicitList.untitled')
  })

  it('keeps the controls locked while a file is being read', async () => {
    let finish: (text: string) => void = () => undefined
    const wrapper = mountView()
    const input = wrapper.get<HTMLInputElement>('[data-testid="explicit-list-file"]')
    const file = new File([''], 'slow.csv', { type: 'text/csv' })
    Object.defineProperty(file, 'text', { value: () => new Promise<string>((resolve) => (finish = resolve)) })
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')
    expect(wrapper.get('[data-testid="explicit-list-check"]').attributes('disabled')).toBeDefined()
    finish(REVIEW)
    await flushPromises()
    expect(wrapper.get('[data-testid="explicit-list-check"]').attributes('disabled')).toBeUndefined()
  })

  it('says when a file cannot be read', async () => {
    const wrapper = mountView()
    const input = wrapper.get<HTMLInputElement>('[data-testid="explicit-list-file"]')
    const file = new File([''], 'broken.csv', { type: 'text/csv' })
    Object.defineProperty(file, 'text', { value: () => Promise.reject(new Error('gone')) })
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')
    await flushPromises()
    expect(wrapper.get('[data-testid="explicit-list-error"]').text()).toBe('tools.explicitList.errors.read')
  })

  it('says why a file cannot be used', async () => {
    const wrapper = mountView()
    await chooseFile(wrapper, 'Title\nDune', 'books.csv')
    expect(wrapper.get('[data-testid="explicit-list-error"]').text()).toBe('tools.explicitList.errors.noIdColumn')
    expect(wrapper.find('[data-testid="explicit-list-file-name"]').exists()).toBe(false)
  })

  it('keeps the check result and shows the error when marking fails, so it can be tried again', async () => {
    api.checkExplicitList.mockResolvedValue({ found: [{ bookId: 1, title: 'Alpha', explicit: false }], missing: [] })
    api.markBooksExplicit.mockRejectedValue(new Error('Server said no'))
    const wrapper = mountView()
    await wrapper.get('[data-testid="explicit-list-paste"]').setValue('1')
    await wrapper.get('[data-testid="explicit-list-check"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid="explicit-list-mark"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="explicit-list-error"]').text()).toBe('Server said no')
    expect(wrapper.find('[data-testid="explicit-list-mark"]').exists()).toBe(true)
  })

  it('shows the error when the check fails', async () => {
    api.checkExplicitList.mockRejectedValue(new Error('Offline'))
    const wrapper = mountView()
    await wrapper.get('[data-testid="explicit-list-paste"]').setValue('1')
    await wrapper.get('[data-testid="explicit-list-check"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="explicit-list-error"]').text()).toBe('Offline')
    expect(wrapper.find('[data-testid="explicit-list-review"]').exists()).toBe(false)
  })
})
