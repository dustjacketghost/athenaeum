import { Permission } from '@bookorbit/types';

import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { BookRequestAlertController } from './book-request-alerts.controller';
import type { BookRequestAlertService } from './book-request-alerts.service';

describe('BookRequestAlertController', () => {
  it('requires the app settings permission', () => {
    expect(Reflect.getMetadata(PERMISSION_KEY, BookRequestAlertController)).toBe(Permission.ManageAppSettings);
  });

  it('reads and saves the alert settings and sends a test alert', async () => {
    const alerts = {
      getSettings: vi.fn().mockResolvedValue('settings'),
      updateSettings: vi.fn().mockResolvedValue('updated'),
      sendTest: vi.fn().mockResolvedValue('sent'),
    };
    const controller = new BookRequestAlertController(alerts as unknown as BookRequestAlertService);
    const dto = {} as never;

    await expect(controller.get()).resolves.toBe('settings');
    await expect(controller.update(dto)).resolves.toBe('updated');
    expect(alerts.updateSettings).toHaveBeenCalledWith(dto);
    await expect(controller.test('discord')).resolves.toBe('sent');
    expect(alerts.sendTest).toHaveBeenCalledWith('discord');
  });
});
