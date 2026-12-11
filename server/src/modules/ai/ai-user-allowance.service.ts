import { ForbiddenException, HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AI_ALLOWANCE_USED_UP, NotificationType, Permission, type UserAiAllowance } from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { NotificationService } from '../notification/notification.service';
import { AiError } from './ai-client.types';
import { aiMonthKey, shiftAiMonth } from './ai-month';
import { AiUserAllowanceRepository, type AiAllowanceHolder } from './ai-user-allowance.repository';

/**
 * A request goes ahead while anything is left, so the last ones of a month may run a few cents over
 * rather than be refused with money still left. Jobs use the same rule to pause and to resume.
 */
export interface AiAllowanceRequest {
  userId?: number;
  jobId?: string;
}

/** Null only for superusers. Nobody else is unlimited: with nothing saved, their limit is $0. */
function limitMicrosOf(holder: AiAllowanceHolder): number | null {
  return holder.isSuperuser ? null : (holder.monthlyLimitMicros ?? 0);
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

export function allowanceNotSetMessage(): string {
  return 'No AI allowance is set for your account yet. Ask the person who runs this server to set one.';
}

/**
 * Fork. A monthly dollar limit per person, on top of the server and feature budgets. It counts the
 * person's own requests (reading help, recaps) and the builds they started. Superusers are never
 * stopped. Everyone else starts at $0 until a limit is saved for them, so switching an AI feature on
 * never opens unlimited spending by itself. When someone runs out, the admins hear once that month.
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
    const limit = limitMicrosOf(holder);
    return {
      month,
      monthlyLimit: limit === null ? null : limit / 1_000_000,
      spentMicros,
      exempt: holder.isSuperuser,
      usedUp: limit !== null && spentMicros >= limit,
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
    const refusal = holder ? await this.refusal(holder, month) : null;
    if (refusal === null) return;
    throw new HttpException({ message: refusal, errorCode: AI_ALLOWANCE_USED_UP }, HttpStatus.TOO_MANY_REQUESTS);
  }

  /**
   * Called before every AI request: throws `AiError('budget')` once the person's allowance is used
   * up, and otherwise answers who pays for the request (null when nobody does).
   */
  async checkRequest(request: AiAllowanceRequest): Promise<number | null> {
    const userId = request.userId ?? (request.jobId ? await this.repo.jobOwner(request.jobId) : null);
    if (userId === null) return null;
    const holder = await this.repo.holder(userId);
    if (!holder) return null;
    const refusal = await this.refusal(holder, aiMonthKey(new Date()));
    if (refusal !== null) throw new AiError('budget', refusal);
    return userId;
  }

  /** For the jobs engine: false while the person a job bills has used up their allowance, so it stays paused. */
  async payerAllowed(userId: number): Promise<boolean> {
    const holder = await this.repo.holder(userId);
    return !holder || (await this.refusal(holder, aiMonthKey(new Date()))) === null;
  }

  /** What to tell the person when their request cannot go ahead; null when it can. */
  private async refusal(holder: AiAllowanceHolder, month: string): Promise<string | null> {
    const limit = limitMicrosOf(holder);
    if (limit === null) return null;
    if (limit === 0) return allowanceNotSetMessage();
    const spent = await this.repo.spentMicros(month, holder.userId);
    if (spent < limit) return null;
    await this.tellAdmins(holder, month, spent);
    return allowanceUsedUpMessage(month);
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
