import { GUARDS_METADATA } from '@nestjs/common/constants';
import { describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../common/types/request-user';
import { AiAllowanceGuard } from '../ai/ai-allowance.guard';
import { HowItEndsController } from './how-it-ends.controller';
import type { HowItEndsService } from './how-it-ends.service';

const user = { id: 7 } as RequestUser;

describe('HowItEndsController', () => {
  const service = { status: vi.fn(), write: vi.fn(), estimate: vi.fn() };
  const controller = new HowItEndsController(service as unknown as HowItEndsService);

  it('answers and starts for the current user', async () => {
    await controller.status(3, user);
    await controller.write(3, { from: 5 }, user);
    expect(service.status).toHaveBeenCalledWith(3, user);
    await controller.estimate(3, { from: 4 }, user);
    expect(service.write).toHaveBeenCalledWith(3, 5, user);
    expect(service.estimate).toHaveBeenCalledWith(3, 4, user);
  });

  it('checks the AI allowance before writing', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, HowItEndsController.prototype.write)).toEqual([AiAllowanceGuard]);
  });
});
