import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../../common/types/request-user';
import { SetRomanceIoLevelDto } from '../dto/set-romance-io-level.dto';
import { RomanceIoExplicitController } from './romance-io-explicit.controller';
import type { RomanceIoExplicitService } from './romance-io-explicit.service';

describe('RomanceIoExplicitController', () => {
  const status = { fromLevel: 4 };
  const service = { status: vi.fn().mockResolvedValue(status), setLevel: vi.fn().mockResolvedValue(status) };
  const controller = new RomanceIoExplicitController(service as unknown as RomanceIoExplicitService);

  it('reads and saves the level', async () => {
    await expect(controller.status()).resolves.toBe(status);
    await expect(controller.setLevel({ fromLevel: 5 }, { id: 3 } as RequestUser)).resolves.toBe(status);
    expect(service.setLevel).toHaveBeenCalledWith(5, 3);
  });

  it('takes only the levels on offer', async () => {
    const errors = (fromLevel: unknown) => validate(plainToInstance(SetRomanceIoLevelDto, { fromLevel }));
    await expect(errors(0)).resolves.toHaveLength(0);
    await expect(errors(4)).resolves.toHaveLength(0);
    await expect(errors(1)).resolves.toHaveLength(1);
    await expect(errors('4')).resolves.toHaveLength(1);
  });
});
