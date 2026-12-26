import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { activateI18nLocale } from '@/i18n'
import TtsResumePrompt from './TtsResumePrompt.vue'

function mountPrompt(chapterIndex: number | null = 4) {
  return mount(TtsResumePrompt, {
    props: { chapterIndex },
    global: {
      stubs: {
        Tooltip: { template: '<div><slot /></div>' },
        TooltipTrigger: { template: '<div><slot /></div>' },
        TooltipContent: true,
      },
    },
  })
}

type Prompt = ReturnType<typeof mountPrompt>

function clickText(wrapper: Prompt, text: string) {
  return wrapper
    .findAll('button')
    .find((button) => button.text() === text)!
    .trigger('click')
}

describe('TtsResumePrompt', () => {
  beforeEach(() => {
    activateI18nLocale('en')
  })

  it('says where reading stopped and offers each way on', async () => {
    const wrapper = mountPrompt()
    expect(wrapper.text()).toContain('From chapter 5')

    await clickText(wrapper, 'Resume')
    await wrapper.get('button[aria-label="Start this page"]').trigger('click')
    await wrapper.get('button[aria-label="Dismiss"]').trigger('click')

    expect(wrapper.emitted('resume')).toHaveLength(1)
    expect(wrapper.emitted('playFromHere')).toHaveLength(1)
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })

  it('asks before clearing the saved position', async () => {
    const wrapper = mountPrompt(null)

    await wrapper.get('button[aria-label="Clear saved position"]').trigger('click')
    expect(wrapper.emitted('clearSavedPosition')).toBeUndefined()
    await clickText(wrapper, 'Cancel')
    await wrapper.get('button[aria-label="Clear saved position"]').trigger('click')
    await clickText(wrapper, 'Clear')

    expect(wrapper.emitted('clearSavedPosition')).toHaveLength(1)
  })
})
