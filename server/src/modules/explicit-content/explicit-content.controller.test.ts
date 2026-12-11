import { describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../common/types/request-user';
import { ExplicitContentController } from './explicit-content.controller';
import type { ExplicitContentService } from './explicit-content.service';

const user = { id: 3 } as RequestUser;
const info = { explicit: true, source: 'manual', reviewed: true, updatedAt: null };

describe('ExplicitContentController', () => {
  const service = { info: vi.fn().mockResolvedValue(info), set: vi.fn().mockResolvedValue(info) };
  const controller = new ExplicitContentController(service as unknown as ExplicitContentService);

  it('reads the book flag for the current user', async () => {
    await expect(controller.info(7, user)).resolves.toBe(info);
    expect(service.info).toHaveBeenCalledWith(7, user);
  });

  it('saves the ticked value', async () => {
    await expect(controller.set(7, { explicit: true }, user)).resolves.toBe(info);
    expect(service.set).toHaveBeenCalledWith(7, true, user);
  });
});
