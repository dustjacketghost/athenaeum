import { ForbiddenException, HttpException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_ALLOWANCE_USED_UP, NotificationType } from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import type { NotificationService } from '../notification/notification.service';
import { AiError } from './ai-client.types';
import type { AiAllowanceHolder, AiUserAllowanceRepository } from './ai-user-allowance.repository';
import { AiUserAllowanceService, allowanceNotSetMessage, allowanceResetLabel } from './ai-user-allowance.service';

const reader = (overrides: Partial<AiAllowanceHolder> = {}): AiAllowanceHolder => ({
  userId: 7,
  username: 'brother',
  isSuperuser: false,
  monthlyLimitMicros: 2_000_000,
  ...overrides,
});

function setup(holder: AiAllowanceHolder | null, spent: number) {
  const repo = {
    holder: vi.fn().mockResolvedValue(holder),
    jobOwner: vi.fn().mockResolvedValue(7),
    spentMicros: vi.fn().mockResolvedValue(spent),
    setLimit: vi.fn().mockResolvedValue(undefined),
    claimNotice: vi.fn().mockResolvedValue(true),
  };
  const notifications = { notify: vi.fn().mockResolvedValue(undefined) };
  const service = new AiUserAllowanceService(repo as unknown as AiUserAllowanceRepository, notifications as unknown as NotificationService);
  return { service, repo, notifications };
}

const user = (overrides: Partial<RequestUser> = {}) => ({ id: 7, isSuperuser: false, permissions: [], ...overrides }) as unknown as RequestUser;

describe('AiUserAllowanceService', () => {
  beforeEach(() => vi.useRealTimers());

  it('lets a person with money left through', async () => {
    const { service } = setup(reader(), 1_500_000);
    await expect(service.assertAvailable(user())).resolves.toBeUndefined();
  });

  it('refuses with 429 and tells the admins once the allowance is used up', async () => {
    const { service, notifications, repo } = setup(reader(), 2_000_000);
    const refusal = await service.assertAvailable(user()).catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(HttpException);
    expect((refusal as HttpException).getStatus()).toBe(429);
    expect((refusal as HttpException).getResponse()).toMatchObject({ errorCode: AI_ALLOWANCE_USED_UP });
    expect(repo.claimNotice).toHaveBeenCalledWith(7, expect.any(String));
    expect(notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        type: NotificationType.AiAllowanceUsedUp,
        scope: expect.objectContaining({ kind: 'permission', excludeUserIds: [7] }),
      }),
    );
  });

  it('tells the admins only once a month', async () => {
    const { service, notifications, repo } = setup(reader(), 3_000_000);
    repo.claimNotice.mockResolvedValue(false);
    await expect(service.assertAvailable(user())).rejects.toBeInstanceOf(HttpException);
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('never limits superusers, with or without a saved limit', async () => {
    const superuser = setup(reader({ isSuperuser: true }), 9_000_000);
    await expect(superuser.service.checkRequest({ userId: 7 })).resolves.toBe(7);
    const nothingSaved = setup(reader({ isSuperuser: true, monthlyLimitMicros: null }), 9_000_000);
    await expect(nothingSaved.service.checkRequest({ userId: 7 })).resolves.toBe(7);
    await expect(nothingSaved.service.state(7)).resolves.toMatchObject({ monthlyLimit: null, exempt: true, usedUp: false });
    expect(superuser.repo.claimNotice).not.toHaveBeenCalled();
  });

  it('treats a person with no saved limit as having $0, and says so without telling the admins', async () => {
    const { service, repo, notifications } = setup(reader({ monthlyLimitMicros: null }), 0);

    const refusal = await service.assertAvailable(user()).catch((error: unknown) => error);
    expect((refusal as HttpException).getStatus()).toBe(429);
    expect((refusal as HttpException).getResponse()).toMatchObject({ message: allowanceNotSetMessage(), errorCode: AI_ALLOWANCE_USED_UP });
    await expect(service.checkRequest({ userId: 7 })).rejects.toMatchObject({ code: 'budget', message: allowanceNotSetMessage() });
    await expect(service.payerAllowed(7)).resolves.toBe(false);
    await expect(service.state(7)).resolves.toMatchObject({ monthlyLimit: 0, exempt: false, usedUp: true });

    expect(repo.claimNotice).not.toHaveBeenCalled();
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('bills a build to the person who started it while anything is left', async () => {
    const { service, repo } = setup(reader(), 1_900_000);
    await expect(service.checkRequest({ jobId: 'job-1' })).resolves.toBe(7);
    expect(repo.jobOwner).toHaveBeenCalledWith('job-1');
    repo.spentMicros.mockResolvedValue(2_000_000);
    await expect(service.checkRequest({ jobId: 'job-1' })).rejects.toMatchObject({ code: 'budget' });
  });

  it('keeps a job paused until its payer has money again', async () => {
    const { service, repo } = setup(reader(), 2_000_000);
    await expect(service.payerAllowed(7)).resolves.toBe(false);
    repo.spentMicros.mockResolvedValue(1_000_000);
    await expect(service.payerAllowed(7)).resolves.toBe(true);
    repo.holder.mockResolvedValue(null);
    await expect(service.payerAllowed(8)).resolves.toBe(true);
  });

  it('does not tell the admins while money is left', async () => {
    const { service, notifications } = setup(reader(), 1_999_999);
    await service.checkRequest({ userId: 7 });
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('skips requests nobody owns', async () => {
    const { service, repo } = setup(reader(), 0);
    repo.jobOwner.mockResolvedValue(null);
    await expect(service.checkRequest({ jobId: 'job-1' })).resolves.toBeNull();
    await expect(service.checkRequest({})).resolves.toBeNull();
  });

  it('throws an AiError the jobs pause on', async () => {
    const { service } = setup(reader(), 2_000_000);
    const error = await service.checkRequest({ userId: 7 }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AiError);
    expect((error as AiError).message).toContain('allowance');
  });

  it('only lets a superuser change a superuser', async () => {
    const { service } = setup(reader({ isSuperuser: true }), 0);
    await expect(service.setLimit(user({ id: 1 }), 7, 5)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('saves dollars as micro-dollars and clears with null', async () => {
    const { service, repo } = setup(reader(), 0);
    await service.setLimit(user({ id: 1, isSuperuser: true }), 7, 2.5);
    expect(repo.setLimit).toHaveBeenCalledWith(7, 2_500_000);
    await service.setLimit(user({ id: 1, isSuperuser: true }), 7, null);
    expect(repo.setLimit).toHaveBeenCalledWith(7, null);
  });

  it('names the first of next month, across the year end', () => {
    expect(allowanceResetLabel('2026-12')).toBe('January 1');
    expect(allowanceResetLabel('2026-03')).toBe('April 1');
  });
});
