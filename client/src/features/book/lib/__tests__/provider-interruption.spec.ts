import { describe, expect, it } from 'vitest'
import type { MetadataProviderSearchStatus } from '@bookorbit/types'
import { i18n } from '@/i18n'
import { interruptionMessage } from '../provider-interruption'

function message(status: Omit<MetadataProviderSearchStatus, 'provider'>): string {
  return interruptionMessage(i18n.global.t, { provider: 'amazon', ...status }, 'Amazon')
}

describe('interruptionMessage', () => {
  it.each([
    [{ outcome: 'timeout' }, 'Amazon took too long to respond.'],
    [{ outcome: 'timeout', problem: { reason: 'unreachable' } }, 'Amazon took too long to respond.'],
    [{ outcome: 'failed', problem: { reason: 'unreachable' } }, 'Amazon could not be reached.'],
    [{ outcome: 'failed', problem: { reason: 'refused', httpStatus: 503 } }, 'Amazon refused the request (error 503).'],
    [{ outcome: 'failed', problem: { reason: 'refused' } }, 'Amazon refused the request.'],
    [{ outcome: 'failed', problem: { reason: 'unreadable' } }, 'Amazon sent a page that could not be read.'],
    [
      { outcome: 'failed', problem: { reason: 'unreadable', page: 'Amazon.com - Continue shopping' } },
      'Amazon sent a page that could not be read. It says: "Amazon.com - Continue shopping"',
    ],
    [{ outcome: 'failed', problem: { reason: 'unknown_id', httpStatus: 404 } }, 'Amazon has no page for the saved ID.'],
    [{ outcome: 'throttled', problem: { reason: 'bot_check' } }, 'Amazon asked for a bot check, which the server cannot answer.'],
  ] as [Omit<MetadataProviderSearchStatus, 'provider'>, string][])('words %o', (status, expected) => {
    expect(message(status)).toBe(expected)
  })
})
