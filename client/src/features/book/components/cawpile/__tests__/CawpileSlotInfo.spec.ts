import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { i18n } from '@/i18n'
import { cawpileScoreColor } from '../../../lib/cawpile'
import CawpileEditor from '../CawpileEditor.vue'

let wrapper: VueWrapper | null = null

function mountEditor() {
  wrapper = mount(CawpileEditor, {
    attachTo: document.body,
    props: { saved: null, stars: null, busy: null, layout: 'popover' },
  })
  return wrapper
}

function infoContent() {
  return document.querySelector('[data-cawpile-info-content]')
}

beforeEach(() => {
  i18n.global.locale.value = 'en'
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

describe('CAWPILE category info (fork)', () => {
  it('gives every category an info button named after it', () => {
    const buttons = mountEditor().findAll('[data-cawpile-info]')

    expect(buttons).toHaveLength(7)
    expect(buttons[0]!.attributes('aria-label')).toBe('What Characters means')
    expect(buttons[6]!.attributes('aria-label')).toBe('What Enjoyment means')
  })

  it('opens on a tap or click and explains how to rate, then closes on a second one', async () => {
    const editor = mountEditor()
    const button = editor.findAll('[data-cawpile-info]')[3]!

    await button.trigger('click')
    await flushPromises()
    expect(button.attributes('aria-expanded')).toBe('true')
    expect(infoContent()?.textContent).toContain('Plot')
    expect(infoContent()?.textContent).toContain('Score low if it dragged')
    expect(infoContent()?.textContent).toContain('9 to 10: outstanding')

    await button.trigger('click')
    await flushPromises()
    expect(button.attributes('aria-expanded')).toBe('false')
  })

  it('opens while a mouse hovers and closes when it leaves', async () => {
    const button = mountEditor().findAll('[data-cawpile-info]')[0]!

    await button.trigger('pointerenter', { pointerType: 'mouse' })
    await flushPromises()
    expect(button.attributes('aria-expanded')).toBe('true')

    await button.trigger('pointerleave', { pointerType: 'mouse' })
    await flushPromises()
    expect(button.attributes('aria-expanded')).toBe('false')
  })

  it('keeps a hovered explanation open once clicked', async () => {
    const button = mountEditor().findAll('[data-cawpile-info]')[0]!

    await button.trigger('pointerenter', { pointerType: 'mouse' })
    await button.trigger('click')
    await button.trigger('pointerleave', { pointerType: 'mouse' })
    await flushPromises()
    expect(button.attributes('aria-expanded')).toBe('true')
  })

  it('switches to the non-fiction explanations', async () => {
    const editor = mountEditor()
    await editor.findAll('[aria-pressed]')[1]!.trigger('click')
    const button = editor.findAll('[data-cawpile-info]')[0]!

    expect(button.attributes('aria-label')).toBe('What Credibility means')
    await button.trigger('click')
    await flushPromises()
    expect(infoContent()?.textContent).toContain('research')
  })

  it('fills scores in the theme button colour instead of the red-to-green ramp', async () => {
    const editor = mountEditor()
    await editor.findAll('[role="radiogroup"]')[0]!.findAll('[role="radio"]')[2]!.trigger('click')
    const steps = editor.findAll('[role="radiogroup"]')[0]!.findAll('[role="radio"]')

    expect(steps[0]!.attributes('style')).toContain('var(--primary)')
    expect(steps[0]!.classes()).toContain('text-primary-foreground')
    expect(steps[3]!.attributes('style')).toBeUndefined()
  })
})

describe('cawpileScoreColor (fork)', () => {
  it('runs from the theme button colour at 1 to its second hue at 10', () => {
    expect(cawpileScoreColor(1)).toBe('color-mix(in oklch, var(--ct-primary-2, var(--primary)) 0.00%, var(--primary))')
    expect(cawpileScoreColor(10)).toBe('color-mix(in oklch, var(--ct-primary-2, var(--primary)) 100.00%, var(--primary))')
    expect(cawpileScoreColor(5.5)).toBe('color-mix(in oklch, var(--ct-primary-2, var(--primary)) 50.00%, var(--primary))')
    expect(cawpileScoreColor(0)).toBe(cawpileScoreColor(1))
  })
})
