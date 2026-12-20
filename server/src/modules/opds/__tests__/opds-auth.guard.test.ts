import { ExecutionContext, ForbiddenException, HttpException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Permission } from '@bookorbit/types';

import { createCoverToken, OPDS_AUTH_FAILURE_LIMITS, OpdsAuthGuard } from '../opds-auth.guard';
import type { OpdsRequestUser } from '../opds-auth.guard';
import type { OpdsUserService } from '../opds-user.service';
import type { AuthService } from '../../auth/auth.service';
import type { PermissionService } from '../../../common/services/permission.service';

const TEST_SECRET = 'test-jwt-secret';

function mockContext(authHeader?: string, tokenParam?: string, url = '/api/v1/opds/libraries', ip = '203.0.113.5') {
  const query: Record<string, string> = {};
  if (tokenParam) query.t = tokenParam;
  const request: Record<string, unknown> = { headers: { authorization: authHeader }, query, url, ip };
  const reply = { header: vi.fn() };
  return {
    request,
    reply,
    context: {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => reply,
      }),
    } as unknown as ExecutionContext,
  };
}

const OPDS_USER = {
  id: 10,
  userId: 1,
  username: 'reader',
  passwordHash: '$2a',
  sortOrder: 'recent' as const,
  createdAt: new Date(),
  updatedAt: new Date(),
};
const PARENT_USER = { id: 1, username: 'admin', name: 'Admin', active: true };
const FULL_USER = {
  id: 1,
  username: 'admin',
  name: 'Admin',
  email: null,
  active: true,
  isSuperuser: false,
  isDefaultPassword: false,
  tokenVersion: 1,
  settings: {},
  avatarUrl: null,
  provisioningMethod: 'local',
  permissions: [Permission.OpdsAccess],
};

function makeGuard(overrides: { validateResult?: unknown; fullUser?: unknown; userHas?: boolean } = {}) {
  const opdsUserService = {
    validateCredentials: vi
      .fn()
      .mockResolvedValue(overrides.validateResult !== undefined ? overrides.validateResult : { opdsUser: OPDS_USER, parentUser: PARENT_USER }),
  };
  const authService = {
    findActingUser: vi.fn().mockResolvedValue(overrides.fullUser !== undefined ? overrides.fullUser : FULL_USER),
  };
  const permissionService = {
    userHas: vi.fn().mockReturnValue(overrides.userHas !== undefined ? overrides.userHas : true),
  };
  const configService = { get: vi.fn().mockReturnValue(TEST_SECRET) };
  return new OpdsAuthGuard(
    opdsUserService as unknown as OpdsUserService,
    authService as unknown as AuthService,
    permissionService as unknown as PermissionService,
    configService as unknown as ConfigService,
  );
}

function basicHeader(user: string, pass: string) {
  return `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;
}

describe('OpdsAuthGuard', () => {
  it('returns 401 with WWW-Authenticate when no Authorization header', async () => {
    const guard = makeGuard();
    const { context, reply } = mockContext(undefined);
    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    expect(reply.header).toHaveBeenCalledWith('WWW-Authenticate', 'Basic realm="bookorbit OPDS"');
  });

  it('returns 401 when Authorization is not Basic', async () => {
    const guard = makeGuard();
    const { context, reply } = mockContext('Bearer xyz');
    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    expect(reply.header).toHaveBeenCalledWith('WWW-Authenticate', 'Basic realm="bookorbit OPDS"');
  });

  it('returns 401 when decoded credentials have no colon', async () => {
    const guard = makeGuard();
    const header = `Basic ${Buffer.from('nocolon').toString('base64')}`;
    const { context, reply } = mockContext(header);
    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    expect(reply.header).toHaveBeenCalledWith('WWW-Authenticate', 'Basic realm="bookorbit OPDS"');
  });

  it('returns 401 when credentials are invalid', async () => {
    const guard = makeGuard({ validateResult: null });
    const { context, reply } = mockContext(basicHeader('bad', 'creds'));
    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    expect(reply.header).toHaveBeenCalledWith('WWW-Authenticate', 'Basic realm="bookorbit OPDS"');
  });

  it('answers 429 after repeated wrong passwords for one name, without checking the password again', async () => {
    const validateCredentials = vi.fn<OpdsUserService['validateCredentials']>().mockResolvedValue(null);
    const guard = new OpdsAuthGuard(
      { validateCredentials } as unknown as OpdsUserService,
      {} as unknown as UserService,
      {} as unknown as PermissionService,
      {} as unknown as ConfigService,
    );
    for (let attempt = 0; attempt < OPDS_AUTH_FAILURE_LIMITS.maxPairFailures; attempt++) {
      await expect(guard.canActivate(mockContext(basicHeader('reader', `guess${attempt}`)).context)).rejects.toThrow(UnauthorizedException);
    }

    const blocked = mockContext(basicHeader('Reader', 'another'));
    await expect(guard.canActivate(blocked.context)).rejects.toMatchObject({ status: 429 });
    await expect(guard.canActivate(blocked.context)).rejects.toBeInstanceOf(HttpException);
    expect(blocked.reply.header).toHaveBeenCalledWith('Retry-After', expect.any(String));
    expect(validateCredentials).toHaveBeenCalledTimes(OPDS_AUTH_FAILURE_LIMITS.maxPairFailures);

    const elsewhere = mockContext(basicHeader('reader', 'guess'), undefined, undefined, '198.51.100.7');
    await expect(guard.canActivate(elsewhere.context)).rejects.toThrow(UnauthorizedException);
  });

  it('checks no more overlapping wrong passwords than the limit allows', async () => {
    const pending: Array<(value: null) => void> = [];
    const validateCredentials = vi.fn<OpdsUserService['validateCredentials']>(() => new Promise((resolve) => pending.push(resolve)));
    const guard = new OpdsAuthGuard(
      { validateCredentials } as unknown as OpdsUserService,
      {} as unknown as UserService,
      {} as unknown as PermissionService,
      {} as unknown as ConfigService,
    );

    const burst = Array.from({ length: OPDS_AUTH_FAILURE_LIMITS.maxPairFailures * 4 }, (_, attempt) =>
      guard.canActivate(mockContext(basicHeader('reader', `guess${attempt}`)).context).catch((error: HttpException) => error.getStatus()),
    );
    await vi.waitFor(() => expect(validateCredentials).toHaveBeenCalledTimes(OPDS_AUTH_FAILURE_LIMITS.maxPairFailures));
    for (const answer of pending) answer(null);

    const statuses = await Promise.all(burst);
    expect(validateCredentials).toHaveBeenCalledTimes(OPDS_AUTH_FAILURE_LIMITS.maxPairFailures);
    expect(statuses.filter((status) => status === 401)).toHaveLength(OPDS_AUTH_FAILURE_LIMITS.maxPairFailures);
    expect(statuses.filter((status) => status === 429)).toHaveLength(OPDS_AUTH_FAILURE_LIMITS.maxPairFailures * 3);
  });

  it('lets a burst of overlapping valid sign-ins through without refusing any', async () => {
    const guard = makeGuard();
    const burst = Array.from({ length: OPDS_AUTH_FAILURE_LIMITS.maxIpFailures * 2 }, () =>
      guard.canActivate(mockContext(basicHeader('reader', 'secret')).context),
    );
    await expect(Promise.all(burst)).resolves.toSatisfy((results: boolean[]) => results.every(Boolean));
  });

  it('does not count successful sign-ins toward the limit', async () => {
    const guard = makeGuard();
    for (let attempt = 0; attempt < OPDS_AUTH_FAILURE_LIMITS.maxIpFailures + 5; attempt++) {
      await expect(guard.canActivate(mockContext(basicHeader('reader', 'secret')).context)).resolves.toBe(true);
    }
  });

  it('returns 401 when parent user is inactive', async () => {
    const guard = makeGuard({ validateResult: { opdsUser: OPDS_USER, parentUser: { ...PARENT_USER, active: false } } });
    const { context } = mockContext(basicHeader('reader', 'pass'));
    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
  });

  it('returns 401 when the parent account cannot act (missing, or a shared account with no live magic link)', async () => {
    const guard = makeGuard({ fullUser: null });
    const { context } = mockContext(basicHeader('reader', 'pass'));
    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
  });

  it('returns 403 when parent user lacks opds_access permission', async () => {
    const guard = makeGuard({ userHas: false });
    const { context } = mockContext(basicHeader('reader', 'pass'));
    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('rejects token auth on non-image routes with Basic challenge', async () => {
    const guard = makeGuard();
    const token = createCoverToken(1, TEST_SECRET);
    const { context, reply } = mockContext(undefined, token, '/api/v1/opds/libraries');
    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    expect(reply.header).toHaveBeenCalledWith('WWW-Authenticate', 'Basic realm="bookorbit OPDS"');
  });

  it('accepts token auth on image routes', async () => {
    const guard = makeGuard();
    const token = createCoverToken(1, TEST_SECRET);
    const { context, request } = mockContext(undefined, token, '/api/v1/opds/42/cover');
    const result = await guard.canActivate(context);
    expect(result).toBe(true);
    expect((request.opdsUser as OpdsRequestUser).userId).toBe(1);
  });

  it('rejects a valid cover token for an account that cannot act, such as a shared account with no live magic link', async () => {
    const guard = makeGuard({ fullUser: null });
    const token = createCoverToken(1, TEST_SECRET);
    const { context } = mockContext(undefined, token, '/api/v1/opds/42/cover');
    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a same-length tampered cover token', async () => {
    const guard = makeGuard();
    const token = createCoverToken(1, TEST_SECRET);
    const tamperedToken = `${token.slice(0, -1)}${token.endsWith('0') ? '1' : '0'}`;
    const { context } = mockContext(undefined, tamperedToken, '/api/v1/opds/42/cover');
    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
  });

  it('attaches opdsUser to request on success', async () => {
    const guard = makeGuard();
    const { context, request } = mockContext(basicHeader('reader', 'pass'));
    const result = await guard.canActivate(context);
    expect(result).toBe(true);
    const opdsUser = request.opdsUser as OpdsRequestUser;
    expect(opdsUser.opdsUserId).toBe(10);
    expect(opdsUser.userId).toBe(1);
    expect(opdsUser.username).toBe('reader');
    expect(opdsUser.sortOrder).toBe('recent');
    expect(opdsUser.isSuperuser).toBe(false);
    expect(typeof opdsUser.coverToken).toBe('string');
    expect(opdsUser.coverToken).toMatch(/^1\./);
  });

  it('handles password containing colons', async () => {
    const guard = makeGuard();
    const { context } = mockContext(basicHeader('reader', 'pa:ss:word'));
    await guard.canActivate(context);
    const svc = (guard as unknown as { opdsUserService: { validateCredentials: vi.Mock } }).opdsUserService;
    expect(svc.validateCredentials).toHaveBeenCalledWith('reader', 'pa:ss:word');
  });
});
