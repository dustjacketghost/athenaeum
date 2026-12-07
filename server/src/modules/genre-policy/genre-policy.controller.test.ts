import { Permission } from '@bookorbit/types';

import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { GenrePolicyController } from './genre-policy.controller';
import type { GenrePolicyService } from './genre-policy.service';

describe('GenrePolicyController', () => {
  it('lets anyone read the allowed genres but needs the metadata permission to change them', () => {
    expect(Reflect.getMetadata(PERMISSION_KEY, GenrePolicyController.prototype.get)).toBeUndefined();
    expect(Reflect.getMetadata(PERMISSION_KEY, GenrePolicyController.prototype.update)).toBe(Permission.ManageMetadataConfig);
  });

  it('reads and saves the policy through the service', async () => {
    const service = { get: vi.fn().mockResolvedValue('policy'), update: vi.fn().mockResolvedValue('updated') };
    const controller = new GenrePolicyController(service as unknown as GenrePolicyService);
    const dto = {} as never;

    await expect(controller.get()).resolves.toBe('policy');
    await expect(controller.update(dto)).resolves.toBe('updated');
    expect(service.update).toHaveBeenCalledWith(dto);
  });
});
