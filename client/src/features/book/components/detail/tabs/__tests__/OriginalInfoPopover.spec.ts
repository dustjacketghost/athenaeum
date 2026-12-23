import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BookOriginal } from '@bookorbit/types'
import OriginalInfoPopover from '../OriginalInfoPopover.vue'

vi.mock('@/lib/api', () => ({ api: vi.fn<(url: string, init?: RequestInit) => Promise<Response>>() }))

import { api } from '@/lib/api'

const PopoverStub = defineComponent({
  name: 'PopoverStub',
  props: { open: Boolean },
  emits: ['update:open'],
  template: '<div :data-open="open"><slot /></div>',
})

const ebook: BookOriginal = {
  fileId: 4,
  format: 'epub',
  fileName: 'hollow tide - l marsh (retail).epub',
  fileCount: 1,
  folder: 'Ebooks/Marsh, L',
  filedAt: '2026-12-23T16:00:00.000Z',
  details: [{ source: 'file', metadata: { title: 'Hollow Tide', authors: ['Lena Marsh'] } }],
}

function respond(items: BookOriginal[], ok = true) {
  vi.mocked(api).mockResolvedValue({ ok, status: ok ? 200 : 500, json: async () => ({ items }) } as Response)
}

async function mountOpen(props: { disabled?: boolean } = {}) {
  const wrapper = mount(OriginalInfoPopover, {
    props: { bookId: 42, ...props },
    global: {
      stubs: {
        Popover: PopoverStub,
        PopoverTrigger: { template: '<div><slot /></div>' },
        PopoverContent: { template: '<div><slot /></div>' },
      },
    },
  })
  expect(api).not.toHaveBeenCalled()
  wrapper.findComponent(PopoverStub).vm.$emit('update:open', true)
  await flushPromises()
  return wrapper
}

describe('OriginalInfoPopover', () => {
  beforeEach(() => {
    vi.mocked(api).mockReset()
  })

  it('shows the saved name, folder and details once opened', async () => {
    respond([ebook])
    const wrapper = await mountOpen()
    expect(api).toHaveBeenCalledWith('/api/v1/books/42/originals')
    const text = wrapper.find('[data-testid="original-info-file"]').text()
    expect(text).toContain('EPUB')
    expect(text).toContain('hollow tide - l marsh (retail).epub')
    expect(text).toContain('Ebooks / Marsh, L')
    expect(text).toContain('Lena Marsh')
  })

  it('hands back the details and closes', async () => {
    respond([ebook])
    const wrapper = await mountOpen()
    await wrapper.find('[data-testid="original-info-put-back"]').trigger('click')
    expect(wrapper.emitted('putBack')).toEqual([[{ title: 'Hollow Tide', authors: ['Lena Marsh'] }]])
    expect(wrapper.findComponent(PopoverStub).props('open')).toBe(false)
  })

  it('waits while the form is busy and offers nothing for a file without details', async () => {
    respond([ebook, { ...ebook, fileId: 5, details: [{ source: 'file', metadata: {} }] }])
    const wrapper = await mountOpen({ disabled: true })
    const buttons = wrapper.findAll('[data-testid="original-info-put-back"]')
    expect(buttons).toHaveLength(1)
    expect(buttons[0]?.attributes('disabled')).toBeDefined()
  })

  it('offers each source of its own when Audiobookshelf details were saved too', async () => {
    respond([{ ...ebook, details: [{ source: 'audiobookshelf', metadata: { title: 'From Audiobookshelf' } }, ...ebook.details] }])
    const wrapper = await mountOpen()
    const buttons = wrapper.findAll('[data-testid="original-info-put-back"]')
    expect(buttons).toHaveLength(2)
    await buttons[0]!.trigger('click')
    expect(wrapper.emitted('putBack')).toEqual([[{ title: 'From Audiobookshelf' }]])
  })

  it('says when nothing was saved or it could not be read', async () => {
    respond([])
    expect((await mountOpen()).find('[role="status"]').text()).not.toBe('')
    vi.mocked(api).mockReset()
    respond([], false)
    const failed = await mountOpen()
    expect(failed.findAll('[data-testid="original-info-file"]')).toHaveLength(0)
    expect(failed.find('[role="status"]').text()).not.toBe('')
  })
})
