import { Permission } from '@bookorbit/types';
import { Test } from '@nestjs/testing';

import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { StoryGuideHubLookupController } from './story-guide-hub-lookup.controller';
import { StoryGuideHubLookupService } from './story-guide-hub-lookup.service';

describe('StoryGuideHubLookupController', () => {
  it('needs the story guide permission', () => {
    expect(Reflect.getMetadata(PERMISSION_KEY, StoryGuideHubLookupController.prototype.lookup)).toBe(Permission.LibraryGenerateStoryGuide);
  });

  it('passes the book and the current user on', async () => {
    const user = { id: 5 } as RequestUser;
    const service = { lookup: vi.fn().mockResolvedValue('answer') };
    const moduleRef = await Test.createTestingModule({
      controllers: [StoryGuideHubLookupController],
      providers: [{ provide: StoryGuideHubLookupService, useValue: service }],
    }).compile();
    const controller = moduleRef.get(StoryGuideHubLookupController);
    await expect(controller.lookup(12, user)).resolves.toBe('answer');
    expect(service.lookup).toHaveBeenCalledWith(12, user);
  });
});
