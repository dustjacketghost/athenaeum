import { mount } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { SceneSkipStatus, SkipScene } from '@bookorbit/types'

import SceneSkipCardBody from '../components/SceneSkipCardBody.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

const status = ref<SceneSkipStatus | null>(null)
vi.mock('../composables/useSceneSkipBook', () => ({
  useSceneSkipBook: () => ({
    status,
    running: computed(() => status.value?.state === 'running'),
    estimate: ref(null),
    estimating: ref(false),
    estimateError: ref(null),
    starting: ref(false),
    startError: ref(null),
    loadEstimate: vi.fn<() => Promise<void>>(),
    scan: vi.fn<() => Promise<boolean>>(),
  }),
}))

const scene = { section: 0, start: 0, endSection: 0, end: 10 } as unknown as SkipScene

function withStatus(next: Partial<SceneSkipStatus>): SceneSkipStatus {
  return {
    state: 'none',
    fileId: 7,
    scenes: [],
    sections: [],
    done: 0,
    total: 0,
    error: null,
    scannedAt: null,
    canScan: true,
    matchesRule: true,
    cost: null,
    model: null,
    ...next,
  }
}

function iconShown(next: Partial<SceneSkipStatus>) {
  status.value = withStatus(next)
  const wrapper = mount(SceneSkipCardBody, { props: { bookId: 1 } })
  return ['none', 'found', 'idle'].filter((name) => wrapper.find(`[data-testid="scene-skip-icon-${name}"]`).exists())
}

describe('SceneSkipCardBody', () => {
  it('shows its own icon when a finished scan found no scenes', () => {
    expect(iconShown({ state: 'ready', scenes: [] })).toEqual(['none'])
  })

  it('shows its own icon when a finished scan found scenes', () => {
    expect(iconShown({ state: 'ready', scenes: [scene] })).toEqual(['found'])
  })

  it('keeps the scene skip icon before a book is scanned', () => {
    expect(iconShown({ state: 'none' })).toEqual(['idle'])
  })

  it('shows neither result icon while a scan runs or after it fails', () => {
    expect(iconShown({ state: 'running' })).toEqual([])
    expect(iconShown({ state: 'failed', error: 'down' })).toEqual([])
  })
})
