import { Permission } from '@bookorbit/types';
import { Test } from '@nestjs/testing';

import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { StoryGuideReportController } from './story-guide-report.controller';
import { StoryGuideReportService } from './story-guide-report.service';

describe('StoryGuideReportController', () => {
  it('is only for those who see AI costs', () => {
    expect(Reflect.getMetadata(PERMISSION_KEY, StoryGuideReportController.prototype.report)).toBe(Permission.ManageAppSettings);
  });

  it('passes the book, the file and the current user on', async () => {
    const user = { id: 5 } as RequestUser;
    const service = { report: vi.fn().mockResolvedValue({ report: null }) };
    const moduleRef = await Test.createTestingModule({
      controllers: [StoryGuideReportController],
      providers: [{ provide: StoryGuideReportService, useValue: service }],
    }).compile();
    const controller = moduleRef.get(StoryGuideReportController);
    await expect(controller.report(12, { fileId: 3 }, user)).resolves.toEqual({ report: null });
    expect(service.report).toHaveBeenCalledWith(12, 3, user);
  });
});
