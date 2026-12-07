import { Permission } from '@bookorbit/types';

import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { ReadHistoryImportController } from './read-history-import.controller';
import type { ReadHistoryImportService } from './read-history-import.service';

const user = { id: 3 } as RequestUser;

describe('ReadHistoryImportController', () => {
  it('keeps StoryGraph behind its sync permission and Audiobookshelf behind app settings', () => {
    const proto = ReadHistoryImportController.prototype;
    expect(Reflect.getMetadata(PERMISSION_KEY, proto.previewStorygraph)).toBe(Permission.StorygraphSync);
    expect(Reflect.getMetadata(PERMISSION_KEY, proto.applyStorygraph)).toBe(Permission.StorygraphSync);
    expect(Reflect.getMetadata(PERMISSION_KEY, proto.previewAudiobookshelf)).toBe(Permission.ManageAppSettings);
    expect(Reflect.getMetadata(PERMISSION_KEY, proto.applyAudiobookshelf)).toBe(Permission.ManageAppSettings);
  });

  it('passes each import on to the service for the current user', async () => {
    const service = {
      previewStorygraph: vi.fn().mockResolvedValue('sg preview'),
      applyStorygraph: vi.fn().mockResolvedValue('sg applied'),
      previewAudiobookshelf: vi.fn().mockResolvedValue('abs preview'),
      applyAudiobookshelf: vi.fn().mockResolvedValue('abs applied'),
    };
    const controller = new ReadHistoryImportController(service as unknown as ReadHistoryImportService);
    const storygraph = {} as never;
    const audiobookshelf = {} as never;

    await expect(controller.previewStorygraph(user, storygraph)).resolves.toBe('sg preview');
    await expect(controller.applyStorygraph(user, storygraph)).resolves.toBe('sg applied');
    await expect(controller.previewAudiobookshelf(user, audiobookshelf)).resolves.toBe('abs preview');
    await expect(controller.applyAudiobookshelf(user, audiobookshelf)).resolves.toBe('abs applied');
    expect(service.previewStorygraph).toHaveBeenCalledWith(user, storygraph);
    expect(service.applyStorygraph).toHaveBeenCalledWith(user, storygraph);
    expect(service.previewAudiobookshelf).toHaveBeenCalledWith(user, audiobookshelf);
    expect(service.applyAudiobookshelf).toHaveBeenCalledWith(user, audiobookshelf);
  });
});
