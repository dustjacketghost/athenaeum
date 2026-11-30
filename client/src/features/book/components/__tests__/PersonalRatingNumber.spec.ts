import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { activateI18nLocale } from '@/i18n'
import { currentRatingScale } from '@/features/book/lib/rating-scale'
import { parseTenPointRating, starsToTenPoints } from '../../lib/rating-number'
import PersonalRatingNumber from '../PersonalRatingNumber.vue'
import PersonalRatingStars from '../PersonalRatingStars.vue'

describe('parseTenPointRating', () => {
  it('turns 1 to 10 in halves into stored stars', () => {
    expect(parseTenPointRating('8.5')).toBe(4.25)
    expect(parseTenPointRating(' 10 ')).toBe(5)
    expect(parseTenPointRating('1')).toBe(0.5)
    expect(parseTenPointRating('7,5')).toBe(3.75)
  })

  it('refuses quarters, out-of-range numbers and text', () => {
    for (const text of ['8.75', '8.3', '0', '0.5', '10.5', '11', '-3', 'abc', '8.', '']) expect(parseTenPointRating(text)).toBeNull()
  })

  it('reads stored stars back as points', () => {
    expect(starsToTenPoints(4.25)).toBe(8.5)
    expect(starsToTenPoints(4.375)).toBe(8.75)
  })
})

describe('PersonalRatingNumber', () => {
  activateI18nLocale('en')

  it('starts as an empty field when unrated, and saves a typed rating on Enter', async () => {
    const wrapper = mount(PersonalRatingNumber, { props: { rating: null, interactive: true } })
    const input = wrapper.get('input')
    expect(input.attributes('placeholder')).toBe('1-10')

    await input.setValue('6.5')
    await input.trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('rate')).toEqual([[3.25]])
  })

  it('shows a star with the number once rated, and opens the field again on click', async () => {
    const wrapper = mount(PersonalRatingNumber, { props: { rating: 3.25, interactive: true } })
    expect(wrapper.find('input').exists()).toBe(false)
    expect(wrapper.get('button').text()).toBe('6.5')
    expect(wrapper.find('svg.lucide-star').exists()).toBe(true)

    await wrapper.get('button').trigger('click')
    expect(wrapper.get('input').element.value).toBe('6.5')
  })

  it('removes the rating when the field is cleared', async () => {
    const wrapper = mount(PersonalRatingNumber, { props: { rating: 3.25, interactive: true } })
    await wrapper.get('button').trigger('click')
    const input = wrapper.get('input')
    await input.setValue('')
    await input.trigger('blur')
    expect(wrapper.emitted('rate')).toEqual([[null]])
  })

  it('marks a quarter value as invalid and saves nothing', async () => {
    const wrapper = mount(PersonalRatingNumber, { props: { rating: null, interactive: true } })
    const input = wrapper.get('input')
    await input.setValue('8.75')
    await input.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('rate')).toBeUndefined()
    expect(input.attributes('aria-invalid')).toBe('true')
  })

  it('does not save the same rating twice', async () => {
    const wrapper = mount(PersonalRatingNumber, { props: { rating: 4, interactive: true } })
    await wrapper.get('button').trigger('click')
    await wrapper.get('input').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('rate')).toBeUndefined()
  })

  it('reads as a star and the number when not editable', () => {
    const wrapper = mount(PersonalRatingNumber, { props: { rating: 3.25 } })
    expect(wrapper.find('input').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('6.5 of 10')
  })
})

describe('PersonalRatingStars on the ten-point scale', () => {
  it('uses the typed field instead of stars', () => {
    currentRatingScale.value = 'ten'
    try {
      const wrapper = mount(PersonalRatingStars, { props: { rating: null, interactive: true } })
      expect(wrapper.find('input').exists()).toBe(true)
      expect(wrapper.findAll('[data-rating]')).toHaveLength(0)
    } finally {
      currentRatingScale.value = 'five'
    }
  })
})
