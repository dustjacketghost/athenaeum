import { describe, expect, it, vi } from 'vitest';

import { BookRequestService } from './book-request.service';

/** Fork: the source status also says whether automatic downloads are on, for the combined Status column. */
function serviceWith(autoGrabEnabled: boolean) {
  const automationSettings = { get: vi.fn().mockResolvedValue({ autoGrabEnabled }) };
  const indexers = { countSources: vi.fn().mockResolvedValue({ configured: 2, enabled: 1 }) };
  const unused = {} as never;
  return new BookRequestService(
    unused,
    unused,
    unused,
    unused,
    unused,
    unused,
    automationSettings as never,
    unused,
    unused,
    unused,
    indexers as never,
    unused,
    unused,
  );
}

describe('BookRequestService.getSourceStatus', () => {
  it('reports the source counts with automatic downloads off', async () => {
    await expect(serviceWith(false).getSourceStatus()).resolves.toEqual({ configured: 2, enabled: 1, autoGrabEnabled: false });
  });

  it('reports automatic downloads on', async () => {
    await expect(serviceWith(true).getSourceStatus()).resolves.toEqual({ configured: 2, enabled: 1, autoGrabEnabled: true });
  });
});
