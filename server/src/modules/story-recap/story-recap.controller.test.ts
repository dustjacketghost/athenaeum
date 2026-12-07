import { Permission } from '@bookorbit/types';

import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { StoryRecapController } from './story-recap.controller';
import type { StoryRecapService } from './story-recap.service';

const user = { id: 5 } as RequestUser;

describe('StoryRecapController', () => {
  it('needs the story guide permission only to write a recap', () => {
    const proto = StoryRecapController.prototype;
    expect(Reflect.getMetadata(PERMISSION_KEY, proto.writeRecap)).toBe(Permission.LibraryGenerateStoryGuide);
    expect(Reflect.getMetadata(PERMISSION_KEY, proto.seriesRecap)).toBeUndefined();
    expect(Reflect.getMetadata(PERMISSION_KEY, proto.webContent)).toBeUndefined();
  });

  it('passes the book and the current user on to the service', async () => {
    const service = {
      seriesRecap: vi.fn().mockResolvedValue('recap'),
      writeRecap: vi.fn().mockResolvedValue('written'),
      webContent: vi.fn().mockResolvedValue('content'),
    };
    const controller = new StoryRecapController(service as unknown as StoryRecapService);

    await expect(controller.seriesRecap(12, user)).resolves.toBe('recap');
    await expect(controller.writeRecap(12, user)).resolves.toBe('written');
    await expect(controller.webContent(12, user)).resolves.toBe('content');
    expect(service.seriesRecap).toHaveBeenCalledWith(12, user);
    expect(service.writeRecap).toHaveBeenCalledWith(12, user);
    expect(service.webContent).toHaveBeenCalledWith(12, user);
  });
});
