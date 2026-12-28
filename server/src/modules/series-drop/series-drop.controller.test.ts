import { describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../common/types/request-user';
import { SeriesDropController } from './series-drop.controller';
import type { SeriesDropService } from './series-drop.service';

describe('SeriesDropController', () => {
  it('drops and restores for the current user', () => {
    const user = { id: 7 } as RequestUser;
    const service = { drop: vi.fn(), undo: vi.fn() };
    const controller = new SeriesDropController(service as unknown as SeriesDropService);
    void controller.drop(3, user);
    void controller.undo(4, user);
    expect(service.drop).toHaveBeenCalledWith(3, user);
    expect(service.undo).toHaveBeenCalledWith(4, user);
  });
});
