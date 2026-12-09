import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReadingDnaWidgetData } from '@bookorbit/types'
import ReadingDnaWidget from '../ReadingDnaWidget.vue'

const fetchReadingDna = vi.fn<() => Promise<ReadingDnaWidgetData>>()

vi.mock('@/features/dashboard/api/dashboard-widget.api', () => ({
  fetchReadingDna: () => fetchReadingDna(),
}))

function data(archetype: string): ReadingDnaWidgetData {
  return {
    archetype,
    lengthScore: 70,
    varietyScore: 20,
    rhythmScore: 40,
    timeScore: 80,
    speedScore: 65,
    lengthLabel: 'Long',
    varietyLabel: 'Focused',
    rhythmLabel: 'Moderate',
    timeLabel: 'Evening',
    speedLabel: 'Speed Demon',
    booksAnalyzed: 26,
  }
}

async function mountWidget(archetype: string) {
  fetchReadingDna.mockResolvedValue(data(archetype))
  const wrapper = mount(ReadingDnaWidget, { attachTo: document.body })
  await flushPromises()
  return wrapper
}

function infoButton(wrapper: Awaited<ReturnType<typeof mountWidget>>) {
  return wrapper.get('button[aria-label="What does this reading type mean?"]')
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ReadingDnaWidget type explanation', () => {
  it('explains the reading type when the info button is tapped', async () => {
    const wrapper = await mountWidget('Deep Specialist')

    await infoButton(wrapper).trigger('click')
    await flushPromises()

    expect(document.body.textContent).toContain('You stick to a small set of genres compared with how many books you finish.')
    expect(document.body.textContent).toContain('Your type comes from the bars below.')
    wrapper.unmount()
  })

  it('opens on mouse hover and closes when the mouse leaves', async () => {
    const wrapper = await mountWidget('Speed Demon')
    const button = infoButton(wrapper)

    button.element.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }))
    await flushPromises()
    expect(button.attributes('aria-expanded')).toBe('true')
    expect(document.body.textContent).toContain('You read quickly, in bursts rather than every day.')

    button.element.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }))
    await flushPromises()
    expect(button.attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('stays open after a mouse click when the pointer leaves', async () => {
    const wrapper = await mountWidget('Deep Specialist')
    const button = infoButton(wrapper)

    button.element.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }))
    button.element.dispatchEvent(new PointerEvent('click', { pointerType: 'mouse', bubbles: true }))
    button.element.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }))
    await flushPromises()

    expect(button.attributes('aria-expanded')).toBe('true')
    wrapper.unmount()
  })

  it('unpins on a second mouse click so leaving closes it again', async () => {
    const wrapper = await mountWidget('Deep Specialist')
    const button = infoButton(wrapper)

    function mouseClick() {
      button.element.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true }))
      button.element.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'mouse', bubbles: true }))
      button.element.dispatchEvent(new PointerEvent('click', { pointerType: 'mouse', bubbles: true }))
    }

    button.element.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }))
    mouseClick()
    await flushPromises()
    mouseClick()
    await flushPromises()
    expect(button.attributes('aria-expanded')).toBe('true')

    button.element.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }))
    await flushPromises()
    expect(button.attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('still shows the general explanation for an unknown type', async () => {
    const wrapper = await mountWidget('Brand New Type')

    await infoButton(wrapper).trigger('click')
    await flushPromises()

    expect(document.body.textContent).toContain('Your type comes from the bars below.')
    wrapper.unmount()
  })
})
