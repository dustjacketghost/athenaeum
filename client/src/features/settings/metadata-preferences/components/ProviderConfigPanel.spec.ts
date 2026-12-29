import { mount } from '@vue/test-utils'
import type { ProviderConfigurations } from '@bookorbit/types'
import { describe, expect, it } from 'vitest'

import ProviderConfigPanel from './ProviderConfigPanel.vue'

function legacyConfigWithoutLibroFm(): ProviderConfigurations {
  return {
    google: { enabled: false, apiKey: '' },
    amazon: { enabled: false, domain: 'amazon.com', cookie: '' },
    goodreads: { enabled: false },
    hardcover: { enabled: false, apiKey: '' },
    openLibrary: { enabled: false },
    itunes: { enabled: false, coverResolution: 'high' },
    audible: { enabled: false, domain: 'com' },
    audnexus: { enabled: false },
    comicvine: { enabled: false, apiKey: '' },
    ranobedb: { enabled: false },
    kobo: { enabled: false, country: 'us', language: 'en' },
  } as ProviderConfigurations
}

describe('ProviderConfigPanel', () => {
  it('does not render or submit providers missing from the backend contract', async () => {
    const wrapper = mount(ProviderConfigPanel, {
      props: {
        config: legacyConfigWithoutLibroFm(),
        statuses: [],
        saving: false,
      },
    })

    expect(wrapper.text()).not.toContain('Libro.fm')
    expect(wrapper.findAll('[role="switch"]')).toHaveLength(11)
    await wrapper.find('form').trigger('submit')
    expect(wrapper.emitted('save')?.[0]?.[0]).not.toHaveProperty('librofm')
    wrapper.unmount()
  })

  it('renders Libro.fm when the backend includes its configuration section', () => {
    const wrapper = mount(ProviderConfigPanel, {
      props: {
        config: { ...legacyConfigWithoutLibroFm(), librofm: { enabled: false } },
        statuses: [],
        saving: false,
      },
    })

    expect(wrapper.text()).toContain('Libro.fm')
    expect(wrapper.findAll('[role="switch"]')).toHaveLength(12)
    wrapper.unmount()
  })

  it('opens and closes the cookie steps from the button beside the Amazon cookie field', async () => {
    const wrapper = mount(ProviderConfigPanel, {
      props: { config: legacyConfigWithoutLibroFm(), statuses: [], saving: false },
    })

    const buttons = wrapper.findAll('button[aria-label="How to get a cookie"]')
    expect(buttons).toHaveLength(1)
    const button = buttons[0]!
    expect(button.attributes('aria-expanded')).toBe('false')
    expect(wrapper.text()).not.toContain('copy(document.cookie)')

    await button.trigger('click')
    const guide = wrapper.find(`[id="${button.attributes('aria-controls')}"]`)
    expect(button.attributes('aria-expanded')).toBe('true')
    expect(guide.findAll('li')).toHaveLength(5)
    expect(guide.find('code').text()).toBe('copy(document.cookie)')

    await button.trigger('click')
    expect(button.attributes('aria-expanded')).toBe('false')
    expect(wrapper.text()).not.toContain('copy(document.cookie)')
    wrapper.unmount()
  })
})
