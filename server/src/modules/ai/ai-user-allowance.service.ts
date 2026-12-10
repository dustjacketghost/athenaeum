import { ForbiddenException, HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AI_ALLOWANCE_USED_UP, NotificationType, Permission, type UserAiAllowance } from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { NotificationService } from '../notification/notification.service';
import { AiError } from './ai-client.types';
import { aiMonthKey, shiftAiMonth } from './ai-month';
import { AiUserAllowanceRepository, type AiAllowanceHolder } from './ai-user-allowance.repository';

export interface AiAllowanceRequest {
  userId?: number;
  jobId?: string;
  /**
   * What the request costs at most, or null to only check that something is left. A reader's single
   * answer may run a few cents over rather than be refused with money still left.
   */
  worstCaseMicros: number | null;
}

function toMicros(dollars: number): number {
  return Math.round(dollars * 1_000_000);
}

/** "January 1": when the allowance comes back, for the person who ran out. */
export function allowanceResetLabel(month: string): string {
  const [year, monthNumber] = shiftAiMonth(month, 1).split('-').map(Number);
  const name = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));
  return `${name} 1`;
}

export function allowanceUsedUpMessage(month: string): string {
  return `Your AI allowance for this month is used up. It resets on ${allowanceResetLabel(month)}.`;
}

/**
 * Fork. A monthly dollar limit per person, on top of the server and feature budgets. It counts the
 * person's own requests (reading help, recaps) and the builds they started. Superusers and people
 * without a limit are never stopped. When someone runs out, the admins hear once that month.
 */
@Injectable()
export class AiUserAllowanceService {
  private readonly logger = new Logger(AiUserAllowanceService.name);

  constructor(
    private readonly repo: AiUserAllowanceRepository,
    private readonly notifications: NotificationService,
  ) {}

  async state(userId: number): Promise<UserAiAllowance> {
    const holder = await this.repo.holder(userId);
    if (!holder) throw new NotFoundException('User not found');
    const month = aiMonthKey(new Date());
    const spentMicros = await this.repo.spentMicros(month, userId);
    const limit = holder.monthlyLimitMicros;
    return {
      month,
      monthlyLimit: limit === null ? null : limit / 1_000_000,
      spentMicros,
      exempt: holder.isSuperuser,
      usedUp: !holder.isSuperuser && limit !== null && spentMicros >= limit,
    };
  }

  async setLimit(actor: RequestUser, userId: number, monthlyLimit: number | null): Promise<UserAiAllowance> {
    const holder = await this.repo.holder(userId);
    if (!holder) throw new NotFoundException('User not found');
    if (holder.isSuperuser && !actor.isSuperuser) throw new ForbiddenException('Only a superuser can change a superuser');
    await this.repo.setLimit(userId, monthlyLimit === null ? null : toMicros(monthlyLimit));
    this.logger.log(`[ai.user_allowance.set] [end] userId=${userId} actorId=${actor.id} limited=${monthlyLimit !== null} - allowance saved`);
    return this.state(userId);
  }

  /** For routes that start AI work: refuses with 429 once the person's allowance is used up. */
  async assertAvailable(user: RequestUser): Promise<void> {
    if (user.isSuperuser) return;
    const month = aiMonthKey(new Date());
    const holder = await this.repo.holder(user.id);
    if (!holder || !(await this.over(holder, month, null))) return;
    throw new HttpException({ message: allowanceUsedUpMessage(month), errorCode: AI_ALLOWANCE_USED_UP }, HttpStatus.TOO_MANY_REQUESTS);
  }

  /** Called before every AI request: throws `AiError('budget')` when it would go past the person's allowance. */
  async checkRequest(request: AiAllowanceRequest): Promise<void> {
    const userId = request.userId ?? (request.jobId ? await this.repo.jobOwner(request.jobId) : null);
    if (userId === null) return;
    const holder = await this.repo.holder(userId);
    if (!holder) return;
    const month = aiMonthKey(new Date());
    if (await this.over(holder, month, request.worstCaseMicros)) {
      throw new AiError('budget', allowanceUsedUpMessage(month));
    }
  }

  private async over(holder: AiAllowanceHolder, month: string, worstCaseMicros: number | null): Promise<boolean> {
    if (holder.isSuperuser || holder.monthlyLimitMicros === null) return false;
    const spent = await this.repo.spentMicros(month, holder.userId);
    const over = worstCaseMicros === null ? spent >= holder.monthlyLimitMicros : spent + worstCaseMicros > holder.monthlyLimitMicros;
    if (over) await this.tellAdmins(holder, month, spent);
    return over;
  }

  private async tellAdmins(holder: AiAllowanceHolder, month: string, spentMicros: number): Promise<void> {
    try {
      if (!(await this.repo.claimNotice(holder.userId, month))) return;
      const limit = (holder.monthlyLimitMicros as number) / 1_000_000;
      this.logger.log(
        `[ai.user_allowance.used_up] [end] userId=${holder.userId} month=${month} limitMicros=${holder.monthlyLimitMicros} spentMicros=${spentMicros} - allowance used up`,
      );
      await this.notifications.notify({
        type: NotificationType.AiAllowanceUsedUp,
        title: `${holder.username} used up their AI allowance`,
        message: `They reached their $${limit.toFixed(2)} limit for this month. Their AI features are paused until ${allowanceResetLabel(month)}.`,
        meta: { userId: holder.userId, username: holder.username, month, monthlyLimit: limit },
        scope: { kind: 'permission', permission: Permission.ManageUsers, excludeUserIds: [holder.userId] },
      });
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      this.logger.warn(
        `[ai.user_allowance.used_up] [fail] userId=${holder.userId} month=${month} errorClass=${err.constructor.name} error="${sanitizeLogValue(err.message)}" - could not tell the admins`,
      );
    }
  }
}
