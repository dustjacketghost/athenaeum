import { BadRequestException, ForbiddenException } from '@nestjs/common';

import { AUDITABLE_KEY, type AuditableOptions } from '../../common/decorators/auditable.decorator';
import { BackupController } from './backup.controller';

function makeController() {
  const backups = {
    overview: vi.fn().mockResolvedValue({ backups: [] }),
    saveSettings: vi.fn((settings: unknown) => Promise.resolve(settings)),
    create: vi.fn().mockResolvedValue({ name: 'b.zip' }),
    remove: vi.fn().mockResolvedValue(undefined),
    restore: vi.fn().mockResolvedValue({ restarting: true }),
    upload: vi.fn().mockResolvedValue({ name: 'up.zip' }),
    pathFor: vi.fn().mockResolvedValue({ path: __filename, size: 123 }),
  };
  return { controller: new BackupController(backups as never), backups };
}

const admin = { id: 1, isSuperuser: true } as never;
const member = { id: 2, isSuperuser: false } as never;

describe('BackupController', () => {
  it('lets a superuser see, make and restore backups', async () => {
    const { controller, backups } = makeController();
    await controller.overview(admin);
    await controller.create(admin);
    await controller.restore(admin, 'bookorbit-backup-x.zip');
    expect(backups.create).toHaveBeenCalledWith('manual');
    expect(backups.restore).toHaveBeenCalledWith('bookorbit-backup-x.zip');
  });

  it.each([
    ['overview', (c: BackupController) => c.overview(member)],
    ['create', (c: BackupController) => c.create(member)],
    ['restore', (c: BackupController) => c.restore(member, 'x.zip')],
    ['remove', (c: BackupController) => c.remove(member, 'x.zip')],
  ])('refuses %s for anyone else', (_name, call) => {
    const { controller, backups } = makeController();
    expect(() => call(controller)).toThrow(ForbiddenException);
    expect(backups.restore).not.toHaveBeenCalled();
    expect(backups.remove).not.toHaveBeenCalled();
  });

  it('saves settings and deletes a backup for a superuser', async () => {
    const { controller, backups } = makeController();
    const settings = { schedule: 'daily' } as never;
    await expect(controller.saveSettings(admin, settings)).resolves.toBe(settings);
    await controller.remove(admin, 'bookorbit-backup-x.zip');
    expect(backups.remove).toHaveBeenCalledWith('bookorbit-backup-x.zip');
  });

  it('refuses an upload with no file, and tells the service when an upload was cut short', async () => {
    const { controller, backups } = makeController();
    await expect(controller.upload(admin, { file: vi.fn().mockResolvedValue(undefined) } as never)).rejects.toThrow(BadRequestException);

    const file = { truncated: false };
    await expect(controller.upload(admin, { file: vi.fn().mockResolvedValue({ file }) } as never)).resolves.toEqual({ name: 'up.zip' });
    const [passed, wasTruncated] = backups.upload.mock.calls[0] as [unknown, () => boolean];
    expect(passed).toBe(file);
    expect(wasTruncated()).toBe(false);
    file.truncated = true;
    expect(wasTruncated()).toBe(true);
  });

  it('sends a backup as a zip download that is never cached', async () => {
    const { controller, backups } = makeController();
    const reply = { header: vi.fn(), send: vi.fn().mockResolvedValue(undefined) };
    await controller.download(admin, 'bookorbit-backup-x.zip', reply as never);

    expect(backups.pathFor).toHaveBeenCalledWith('bookorbit-backup-x.zip');
    expect(reply.header).toHaveBeenCalledWith('Content-Type', 'application/zip');
    expect(reply.header).toHaveBeenCalledWith('Content-Length', '123');
    expect(reply.header).toHaveBeenCalledWith('Content-Disposition', 'attachment; filename="bookorbit-backup-x.zip"');
    expect(reply.header).toHaveBeenCalledWith('Cache-Control', 'no-store');
    const stream = reply.send.mock.calls[0]?.[0] as { destroy: () => void };
    stream.destroy();
  });

  it('names the backup in the audit log when one is deleted or restored', () => {
    const req = { params: { name: 'bookorbit-backup-x.zip' } } as never;
    const describe = (method: 'remove' | 'restore') => {
      const { description } = Reflect.getMetadata(AUDITABLE_KEY, BackupController.prototype[method]) as AuditableOptions;
      return typeof description === 'function' ? description(req, undefined) : description;
    };
    expect(describe('remove')).toBe('Deleted backup bookorbit-backup-x.zip');
    expect(describe('restore')).toBe('Restored backup bookorbit-backup-x.zip');
  });
});
