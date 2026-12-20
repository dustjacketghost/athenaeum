import { describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../common/types/request-user';
import { SceneSkipController } from './scene-skip.controller';
import type { SceneSkipService } from './scene-skip.service';

const user = { id: 3 } as RequestUser;

describe('SceneSkipController', () => {
  const service = {
    status: vi.fn().mockResolvedValue({ state: 'none' }),
    passages: vi.fn().mockResolvedValue({ fileId: 4, passages: [] }),
    scan: vi.fn().mockResolvedValue({ state: 'running' }),
    estimate: vi.fn().mockResolvedValue({ passages: 3 }),
  };
  const controller = new SceneSkipController(service as unknown as SceneSkipService);

  it('passes the status request through', async () => {
    await expect(controller.status(7, 4, user)).resolves.toEqual({ state: 'none' });
    expect(service.status).toHaveBeenCalledWith(7, 4, user);
  });

  it('passes the passages request through', async () => {
    await expect(controller.passages(7, undefined, user)).resolves.toEqual({ fileId: 4, passages: [] });
    expect(service.passages).toHaveBeenCalledWith(7, undefined, user);
  });

  it('starts a scan, fresh only when asked', async () => {
    await controller.scan(7, { fileId: 4 }, user);
    expect(service.scan).toHaveBeenCalledWith(7, 4, false, user, false);
    await controller.scan(7, { again: true, anyway: true }, user);
    expect(service.scan).toHaveBeenLastCalledWith(7, undefined, true, user, true);
  });

  it('passes the estimate request through', async () => {
    await expect(controller.estimate(7, { fileId: 4 }, user)).resolves.toEqual({ passages: 3 });
    expect(service.estimate).toHaveBeenCalledWith(7, 4, user);
  });
});
