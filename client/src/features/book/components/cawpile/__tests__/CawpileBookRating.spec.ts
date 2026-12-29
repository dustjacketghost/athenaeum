import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { CawpileRating } from '@bookorbit/types'
import { i18n } from '@/i18n'
import type { CawpilePersist } from '@/features/book/lib/cawpile'
import CawpileBookRating from '../CawpileBookRating.vue'

const state = vi.hoisted(() => ({ settings: {} as { cawpileRatings?: boolean } }))

vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user: ref({ id: 1, settings: state.settings }) }) }))

const scored: CawpileRating = { variant: 'fiction', scores: { c: 9, a: 8, w: 9, p: 7, i: 8, l: 7, e: 10 }, score: 8.3 }

let wrapper: VueWrapper | null = null

function mountRating(props: Partial<InstanceType<typeof CawpileBookRating>['$props']> = {}) {
  const persist = vi.fn<CawpilePersist>().mockResolvedValue(true)
  wrapper = mount(CawpileBookRating, {
    attachTo: document.body,
    props: { cawpile: scored, stars: 4, persist, ...props },
    slots: { default: '<p data-fallback>stars</p>' },
  })
  return wrapper
}

async function unfold(card: VueWrapper) {
  await card.get('[data-cawpile-summary]').trigger('click')
}

beforeEach(() => {
  i18n.global.locale.value = 'en'
  state.settings = { cawpileRatings: true }
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

describe('CawpileBookRating', () => {
  it('starts folded on the exact score', () => {
    const card = mountRating()
    const summary = card.get('[data-cawpile-summary]')

    expect(summary.text().replace(/\s+/g, '')).toBe('8.3/10')
    expect(summary.attributes('aria-expanded')).toBe('false')
    expect(card.find('[data-cawpile-panel]').exists()).toBe(false)
    expect(card.find('[data-fallback]').exists()).toBe(false)
  })

  it('unfolds into the seven scores and folds away again', async () => {
    const card = mountRating()

    await unfold(card)
    const panel = card.get('[data-cawpile-panel]')
    expect(card.get('[data-cawpile-summary]').attributes()).toMatchObject({ 'aria-expanded': 'true', 'aria-controls': panel.attributes('id') })
    expect(panel.findAll('[data-cawpile-score]')).toHaveLength(7)
    expect(panel.get('[data-cawpile-score="p"]').text()).toContain('Plot')
    expect(panel.get('[data-cawpile-score="p"]').text()).toContain('7')

    await unfold(card)
    expect(card.find('[data-cawpile-panel]').exists()).toBe(false)
  })

  it('starts folded again when a cleared score is replaced', async () => {
    const card = mountRating()
    await unfold(card)

    await card.setProps({ cawpile: null, stars: null })
    await card.setProps({ cawpile: scored, stars: 4 })

    expect(card.get('[data-cawpile-summary]').attributes('aria-expanded')).toBe('false')
    expect(card.find('[data-cawpile-panel]').exists()).toBe(false)
  })

  it('unfolds the scores in the place it is given', async () => {
    const panelTarget = document.body.appendChild(document.createElement('div'))
    const card = mountRating({ panelTarget })

    await unfold(card)
    expect(panelTarget.querySelectorAll('[data-cawpile-score]')).toHaveLength(7)

    await unfold(card)
    expect(panelTarget.childElementCount).toBe(0)
  })

  it('opens the rating window from the pencil', async () => {
    const card = mountRating()
    await unfold(card)

    await card.get('[data-cawpile-edit]').trigger('click')
    await flushPromises()

    expect(document.body.querySelector('[role="dialog"] h2')?.textContent).toBe('Rate with CAWPILE')
  })

  it('shows the scores of a locked rating without a way to change them', async () => {
    const card = mountRating({ readonly: true })
    await unfold(card)

    expect(card.findAll('[data-cawpile-score]')).toHaveLength(7)
    expect(card.find('[data-cawpile-edit]').exists()).toBe(false)
  })

  it('keeps the dot on a book whose stars were changed by hand', () => {
    const card = mountRating({ stars: 5 })

    expect(card.find('[data-cawpile-hand-dot]').exists()).toBe(true)
    expect(card.get('[data-cawpile-summary]').attributes('aria-label')).toContain('stars changed by hand')
  })

  it('leaves the usual rating in place for a book without scores or with CAWPILE off', () => {
    expect(mountRating({ cawpile: null }).find('[data-fallback]').exists()).toBe(true)
    wrapper!.unmount()

    state.settings = {}
    const card = mountRating()
    expect(card.find('[data-fallback]').exists()).toBe(true)
    expect(card.find('[data-cawpile-summary]').exists()).toBe(false)
  })
})
