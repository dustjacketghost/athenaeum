import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import TaxonomyWordChip from '../TaxonomyWordChip.vue'
import TaxonomyTypedWordPrompt from '../TaxonomyTypedWordPrompt.vue'
import type { TaxonomyTarget } from '../../composables/useTaxonomyQuickDecide'

const targets: TaxonomyTarget[] = [
  { name: 'Young Adult', kind: 'age' },
  { name: 'Paranormal', kind: 'genre' },
  { name: 'Cozy', kind: 'tag' },
]

let wrapper: VueWrapper | null = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

function click(testId: string) {
  const button = document.body.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)
  if (!button) throw new Error(`missing ${testId}`)
  button.click()
}

describe('TaxonomyWordChip', () => {
  it('draws a list word as a plain pill with no menu', () => {
    wrapper = mount(TaxonomyWordChip, { props: { item: 'Paranormal', status: { state: 'listed' }, targets } })

    expect(wrapper.find('[data-testid="taxonomy-unknown-chip"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Paranormal')
  })

  it('explains what a translated word becomes', () => {
    wrapper = mount(TaxonomyWordChip, {
      props: {
        item: 'Cozy Mystery',
        status: { state: 'translated', translation: { id: 1, word: 'Cozy Mystery', action: 'same', targets: ['Mystery', 'Cozy'] } },
        targets,
      },
    })

    expect(wrapper.find('span').attributes('title')).toContain('Mystery + Cozy')
  })

  it('offers the choices for a new word and reports the one picked', async () => {
    wrapper = mount(TaxonomyWordChip, { props: { item: 'Witchy Romance', status: { state: 'unknown' }, targets }, attachTo: document.body })

    await wrapper.get('[data-testid="taxonomy-unknown-chip"] button').trigger('click')
    await flushPromises()
    click('taxonomy-add-tag')

    expect(wrapper.emitted('decide')).toEqual([['Witchy Romance', { action: 'tag' }]])
  })

  it('saves a split from the Same as picker', async () => {
    wrapper = mount(TaxonomyWordChip, { props: { item: 'Cozy Paranormal', status: { state: 'unknown' }, targets }, attachTo: document.body })

    await wrapper.get('[data-testid="taxonomy-unknown-chip"] button').trigger('click')
    await flushPromises()
    click('taxonomy-same')
    await flushPromises()
    const rows = [...document.body.querySelectorAll<HTMLButtonElement>('[data-testid="taxonomy-same-as"] button[aria-pressed]')]
    rows.find((row) => row.textContent?.includes('Paranormal'))!.click()
    rows.find((row) => row.textContent?.includes('Cozy'))!.click()
    await flushPromises()
    ;[...document.body.querySelectorAll<HTMLButtonElement>('[data-testid="taxonomy-same-as"] button')].at(-1)!.click()

    expect(wrapper.emitted('decide')).toEqual([['Cozy Paranormal', { action: 'same', targets: ['Paranormal', 'Cozy'] }]])
  })
})

describe('TaxonomyTypedWordPrompt', () => {
  it('puts the list of the box the word was typed into first', async () => {
    wrapper = mount(TaxonomyTypedWordPrompt, { props: { typed: { word: 'Cottagecore', field: 'tag', state: 'unknown' }, targets } })

    expect(wrapper.get('[data-testid="taxonomy-typed-first"]').text()).toContain('Add as tag')
    await wrapper.get('[data-testid="taxonomy-typed-second"]').trigger('click')

    expect(wrapper.emitted('decide')).toEqual([[{ action: 'genre' }]])
  })

  it('lets you pick one meaning of a pick-per-book word for this book', async () => {
    wrapper = mount(TaxonomyTypedWordPrompt, {
      props: { typed: { word: 'Love', field: 'genre', state: 'pick', targets: ['Romance', 'Relationships'] }, targets },
    })

    const romance = wrapper.findAll('button').find((button) => button.text() === 'Romance')!
    await romance.trigger('click')

    expect(wrapper.emitted('pick')).toEqual([['Romance']])
  })

  it('lets you exclude a typed word', async () => {
    wrapper = mount(TaxonomyTypedWordPrompt, { props: { typed: { word: 'Fix', field: 'tag', state: 'unknown' }, targets } })

    await wrapper.get('[data-testid="taxonomy-typed-exclude"]').trigger('click')

    expect(wrapper.emitted('decide')).toEqual([[{ action: 'drop' }]])
  })
})
