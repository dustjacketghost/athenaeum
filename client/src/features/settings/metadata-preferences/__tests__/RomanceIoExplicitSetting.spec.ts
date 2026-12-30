import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MetadataHttpProviderView, RomanceIoExplicitStatus } from '@bookorbit/types'

const api = vi.fn<(...args: unknown[]) => Promise<Response>>()
vi.mock('@/lib/api', () => ({ api: (...args: unknown[]) => api(...args) }))

import ExternalProviderSheet from '../components/ExternalProviderSheet.vue'

const SheetStub = defineComponent({
  name: 'SettingsEditorSheet',
  props: ['dirty'],
  emits: ['save'],
  setup(props, { slots, emit }) {
    return () => h('div', { 'data-dirty': String(props.dirty) }, [slots.default?.(), h('button', { id: 'save', onClick: () => emit('save') })])
  },
})

const status = (over: Partial<RomanceIoExplicitStatus> = {}): RomanceIoExplicitStatus => ({
  fromLevel: 4,
  active: true,
  waiting: false,
  checked: 1204,
  total: 3968,
  marked: 87,
  ...over,
})
const reply = (code: number, body: unknown = {}) => Promise.resolve(new Response(JSON.stringify(body), { status: code }))

async function mountSheet(key: string) {
  const provider = { id: 1, key, baseUrl: 'http://romanceio:8080', allowPrivateAddress: true, timeoutMs: 10_000, info: null }
  const wrapper = mount(ExternalProviderSheet, {
    props: {
      open: true,
      provider: provider as unknown as MetadataHttpProviderView,
      busy: false,
      testing: false,
      testResult: null,
      error: null,
    },
    global: { stubs: { SettingsEditorSheet: SheetStub } },
  })
  await flushPromises()
  return wrapper
}

describe('RomanceIoExplicitSetting', () => {
  beforeEach(() => api.mockReset())

  it('shows only for Romance.io', async () => {
    const wrapper = await mountSheet('libris')
    expect(wrapper.find('[data-testid="romance-io-explicit"]').exists()).toBe(false)
    expect(api).not.toHaveBeenCalled()
  })

  it('shows the saved level and the progress, and saves a new level with the sheet', async () => {
    api.mockReturnValueOnce(reply(200, status())).mockReturnValueOnce(reply(200, status({ fromLevel: 3 })))
    const wrapper = await mountSheet('romanceio')
    expect((wrapper.get('input[type="radio"]:checked').element as HTMLInputElement).value).toBe('4')
    expect(wrapper.text()).toContain('1,204 of 3,968 books checked, 87 marked Explicit.')
    expect(wrapper.get('[data-dirty]').attributes('data-dirty')).toBe('false')

    await wrapper.get('input[type="radio"][value="3"]').setValue()
    expect(wrapper.get('[data-dirty]').attributes('data-dirty')).toBe('true')
    await wrapper.get('#save').trigger('click')
    await flushPromises()
    expect(api).toHaveBeenLastCalledWith('/api/v1/explicit-content/romance-io', expect.objectContaining({ method: 'PUT', body: '{"fromLevel":3}' }))
    expect(wrapper.emitted('save')).toHaveLength(1)
  })

  it('warns before a higher level or Off removes flags', async () => {
    api.mockReturnValueOnce(reply(200, status()))
    const wrapper = await mountSheet('romanceio')
    await wrapper.get('input[type="radio"][value="0"]').setValue()
    expect(wrapper.text()).toContain("Saving removes Romance.io's Explicit flags")
    await wrapper.get('input[type="radio"][value="5"]').setValue()
    expect(wrapper.text()).toContain('Saving removes the Explicit flags below this level')
    await wrapper.get('input[type="radio"][value="3"]').setValue()
    expect(wrapper.text()).not.toContain('Saving removes')
  })

  it('says when Romance.io is off or has stopped answering', async () => {
    api.mockReturnValueOnce(reply(200, status({ active: false }))).mockReturnValueOnce(reply(200, status({ waiting: true })))
    expect((await mountSheet('romanceio')).text()).toContain('Enable Romance.io to check your library.')
    expect((await mountSheet('romanceio')).text()).toContain('Romance.io stopped answering.')
  })

  it('keeps the sheet open when the level could not be loaded or saved', async () => {
    api.mockReturnValueOnce(reply(500))
    expect((await mountSheet('romanceio')).get('[role="alert"]').text()).toBe('This setting could not be loaded.')

    api.mockReturnValueOnce(reply(200, status())).mockReturnValueOnce(reply(500))
    const wrapper = await mountSheet('romanceio')
    await wrapper.get('input[type="radio"][value="5"]').setValue()
    await wrapper.get('#save').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toBe('This setting could not be saved.')
    expect(wrapper.emitted('save')).toBeUndefined()
  })

  it('ignores an answer meant for an earlier opening', async () => {
    let answerFirst: (response: Response) => void = () => {}
    api.mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve))).mockReturnValueOnce(reply(200, status()))
    const wrapper = await mountSheet('romanceio')
    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    await flushPromises()
    await wrapper.get('input[type="radio"][value="5"]').setValue()
    answerFirst(await reply(200, status()))
    await flushPromises()
    expect((wrapper.get('input[type="radio"]:checked').element as HTMLInputElement).value).toBe('5')
  })
})
