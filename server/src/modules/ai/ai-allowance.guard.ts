import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';

import type { RequestUser } from '../../common/types/request-user';
import { AiUserAllowanceService } from './ai-user-allowance.service';

/**
 * Fork. On routes that start AI work: refuses with 429 and a plain message once the person's
 * monthly AI allowance is used up, before any work is queued or any book text is read.
 */
@Injectable()
export class AiAllowanceGuard implements CanActivate {
  constructor(private readonly allowances: AiUserAllowanceService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const user = context.switchToHttp().getRequest<{ user?: RequestUser }>().user;
    if (user) await this.allowances.assertAvailable(user);
    return true;
  }
}
