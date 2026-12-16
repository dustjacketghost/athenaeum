import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { toast } from 'vue-sonner'
import Toaster from '../sonner/Sonner.vue'

describe('Toaster', () => {
  afterEach(() => {
    toast.dismiss()
    document.body.innerHTML = ''
  })

  /** An open sheet closes on a press outside it; a press on a toast's Undo must not count as one. */
  it('keeps a press on a toast from reaching the page underneath', async () => {
    const wrapper = mount(Toaster, { attachTo: document.body })
    const outside = vi.fn<(event: Event) => void>()
    document.addEventListener('pointerdown', outside)

    toast.success('Added Witty to Tags', { action: { label: 'Undo', onClick: vi.fn<() => void>() } })
    await flushPromises()
    await nextTick()

    const item = wrapper.find('[data-sonner-toast]')
    expect(item.exists()).toBe(true)
    expect(item.classes()).toContain('pointer-events-auto')
    // jsdom has no pointer capture, which the toast's swipe handling starts on a press.
    Object.assign(item.element, { setPointerCapture: vi.fn<() => void>() })
    item.element.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    expect(outside).not.toHaveBeenCalled()

    document.removeEventListener('pointerdown', outside)
    wrapper.unmount()
  })
})
