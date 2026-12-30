import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { BookChapterWriteBack } from '@bookorbit/types'
import { setI18nLocale } from '@/i18n'
import ChapterSaveBar from '../ChapterSaveBar.vue'

const AVAILABLE: BookChapterWriteBack = { available: true, reason: null, fileCount: 3 }

let wrapper: VueWrapper | null = null

async function mountBar(
  props: {
    dirty?: boolean
    saving?: boolean
    writeBack?: BookChapterWriteBack | null
    writing?: boolean
    writePercent?: number | null
    earlierWrite?: { percent: number | null } | null
  } = {},
) {
  await setI18nLocale('en')
  wrapper = mount(ChapterSaveBar, {
    props: {
      lock: true,
      dirty: props.dirty ?? false,
      errorCount: 0,
      warningCount: 0,
      saving: props.saving ?? false,
      canUndo: false,
      canRedo: false,
      writeBack: props.writeBack === undefined ? AVAILABLE : props.writeBack,
      writing: props.writing ?? false,
      writePercent: props.writePercent,
      earlierWrite: props.earlierWrite,
    },
    attachTo: document.body,
  })
  await flushPromises()
}

async function openMenu() {
  await wrapper!.get('button[aria-label="More save options"]').trigger('keydown', { key: 'Enter' })
  await flushPromises()
}

function item(label: string): HTMLElement {
  return [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((candidate) => candidate.textContent?.trim() === label)!
}

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('ChapterSaveBar write to files', () => {
  it('offers saving and writing together while there are unsaved changes', async () => {
    await mountBar({ dirty: true })
    await openMenu()

    expect(item('Save and write to files').hasAttribute('data-disabled')).toBe(false)
    expect(item('Write saved chapters to files').hasAttribute('data-disabled')).toBe(true)

    item('Save and write to files').click()
    await flushPromises()

    expect(wrapper!.emitted('saveAndWrite')).toHaveLength(1)
  })

  it('offers writing the saved list once everything is saved', async () => {
    await mountBar()
    await openMenu()

    item('Write saved chapters to files').click()
    await flushPromises()

    expect(wrapper!.emitted('writeFiles')).toHaveLength(1)
  })

  it('says why writing is not possible and keeps both actions off', async () => {
    await mountBar({ dirty: true, writeBack: { available: false, reason: 'format_not_supported', fileCount: 2 } })
    await openMenu()

    expect(item('Save and write to files').hasAttribute('data-disabled')).toBe(true)
    expect(item('Write saved chapters to files').hasAttribute('data-disabled')).toBe(true)
    expect(document.body.textContent).toContain('Only M4B, M4A and MP3 can.')
  })

  it('reports a write in progress and holds the menu shut', async () => {
    await mountBar({ writing: true })

    expect(wrapper!.get('[role="status"]').text()).toBe('Writing to files')
    expect(wrapper!.get('button[aria-label="More save options"]').attributes('disabled')).toBeDefined()
  })

  it.each([
    [null, 'Waiting', undefined],
    [0, 'Writing 0%', '0'],
    [42, 'Writing 42%', '42'],
    [100, 'Finishing', '100'],
  ])('fills the save button while the files are written: %s', async (writePercent, text, valueNow) => {
    await mountBar({ writing: true, writePercent })

    const progress = wrapper!.get('[role="progressbar"]')
    expect(progress.attributes('aria-valuetext')).toBe(text)
    expect(progress.attributes('aria-valuenow')).toBe(valueNow)
    expect(progress.get('.write-fill').attributes('style')).toContain(`${100 - (writePercent ?? 0)}%`)
  })

  it.each([
    [null, 'Waiting'],
    [42, 'Waiting 42%'],
    [100, 'Waiting'],
  ])('fills the save button while a save waits for an earlier rewrite: %s', async (percent, text) => {
    await mountBar({ dirty: true, saving: true, earlierWrite: { percent } })

    expect(wrapper!.get('[role="status"]').text()).toBe('Finishing an earlier file update')
    expect(wrapper!.get('[role="progressbar"]').attributes('aria-valuetext')).toBe(text)
  })

  it('keeps the spinner for a save that waits for nothing', async () => {
    await mountBar({ dirty: true, saving: true })

    expect(wrapper!.find('[role="progressbar"]').exists()).toBe(false)
  })

  it('shows the ordinary save button when nothing is being written', async () => {
    await mountBar({ dirty: true })

    expect(wrapper!.find('[role="progressbar"]').exists()).toBe(false)
  })

  it('names the main button for writing too when the library writes chapters on every save', async () => {
    await mountBar({ dirty: true, writeBack: { ...AVAILABLE, autoWrite: true } })
    const save = wrapper!.findAll('button').find((button) => button.text().includes('Save and write to files'))
    expect(save).toBeDefined()
    expect(save!.attributes('title')).toContain('whenever they are saved')
  })

  it('keeps the plain label when the library does not write on save, or writing is unavailable', async () => {
    await mountBar({ dirty: true })
    expect(wrapper!.text()).toContain('Save chapters')
    wrapper!.unmount()
    await mountBar({ dirty: true, writeBack: { available: false, reason: 'library_disabled', fileCount: 3, autoWrite: true } })
    expect(wrapper!.text()).toContain('Save chapters')
  })
})

it('reserves space for toasts above the visible save bar and releases it on unmount', async () => {
  await mountBar()
  const bounds = vi.spyOn(wrapper!.element, 'getBoundingClientRect')
  const style = document.documentElement.style
  const clearance = '--chapter-save-bar-clearance'

  bounds.mockReturnValue(new DOMRect(0, window.innerHeight - 64, 600, 48))
  window.dispatchEvent(new Event('resize'))
  await flushPromises()
  expect(style.getPropertyValue(clearance)).toBe('76px')

  bounds.mockReturnValue(new DOMRect(0, window.innerHeight - 88, 600, 72))
  window.dispatchEvent(new Event('resize'))
  await flushPromises()
  expect(style.getPropertyValue(clearance)).toBe('100px')

  wrapper!.unmount()
  wrapper = null
  expect(style.getPropertyValue(clearance)).toBe('')
})
