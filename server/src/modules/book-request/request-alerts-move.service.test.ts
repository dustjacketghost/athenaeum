import { Logger } from '@nestjs/common';

import { RequestAlertsMoveService } from './request-alerts-move.service';

const WEBHOOK = 'https://discord.com/api/webhooks/1/token';

function make(values: Record<string, string>, { providerId = 5 as number | null, addShared = vi.fn().mockResolvedValue(1) } = {}) {
  const settings = new Map(Object.entries(values).map(([key, value]) => [`book_request_alerts.${key}`, value]));
  const appSettings = {
    getValues: vi.fn().mockResolvedValue(settings),
    setValue: vi.fn((key: string, value: string) => Promise.resolve(void settings.set(key, value))),
  };
  const credentials = {
    decrypt: vi.fn((sealed: string) => {
      if (sealed !== 'sealed') throw new Error('wrong key');
      return WEBHOOK;
    }),
  };
  const mail = { providerId: vi.fn().mockResolvedValue(providerId) };
  const service = new RequestAlertsMoveService(appSettings as never, credentials as never, mail as never, { addShared } as never);
  return { service, addShared, settings };
}

const NEW_REQUESTS = {
  preset: 'custom',
  requestEvents: ['book_request_submitted', 'book_request_auto_approved'],
  levels: {},
  newBooks: 'off',
  skipAdminRequests: true,
};

describe('RequestAlertsMoveService', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it('turns what was set up into shared channels, once', async () => {
    const { service, addShared } = make({
      discord_enabled: 'true',
      discord_webhook_enc: 'sealed',
      email_enabled: 'false',
      email_to: '["admin@example.com"]',
    });
    await service.onApplicationBootstrap();
    await service.onApplicationBootstrap();

    expect(addShared.mock.calls.map(([channel]) => channel as unknown)).toEqual([
      { service: 'discord', name: 'Request alerts', events: NEW_REQUESTS, status: 'active', discord: { url: WEBHOOK } },
      {
        service: 'email',
        name: 'Request alerts',
        events: NEW_REQUESTS,
        status: 'off',
        email: { mailServerId: 5, addresses: ['admin@example.com'] },
      },
    ]);
  });

  it('keeps telling about requests by admins where that was switched on', async () => {
    const { service, addShared } = make({ discord_enabled: 'true', discord_webhook_enc: 'sealed', include_admin_requests: 'true' });
    await service.onApplicationBootstrap();

    expect(addShared).toHaveBeenCalledTimes(1);
    expect(addShared.mock.calls[0][0].events).not.toHaveProperty('skipAdminRequests');
  });

  it('adds nothing where no alerts were set up, or without a mail server', async () => {
    const none = make({});
    await none.service.onApplicationBootstrap();
    expect(none.addShared).not.toHaveBeenCalled();

    const noServer = make({ email_enabled: 'true', email_to: '["admin@example.com"]' }, { providerId: null });
    await noServer.service.onApplicationBootstrap();
    expect(noServer.addShared).not.toHaveBeenCalled();
  });

  it('never stops the start, and tries what failed again at the next one without repeating the rest', async () => {
    const addShared = vi.fn(({ service }: { service: string }) => (service === 'email' ? Promise.reject(new Error('key file')) : Promise.resolve(1)));
    const { service, settings } = make(
      { discord_enabled: 'true', discord_webhook_enc: 'sealed', email_enabled: 'true', email_to: '["admin@example.com"]' },
      { addShared },
    );
    await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();
    await service.onApplicationBootstrap();

    expect(addShared.mock.calls.map(([channel]) => channel.service)).toEqual(['discord', 'email', 'email']);
    expect(settings.get('book_request_alerts.discord_moved')).toBe('true');
    expect(settings.has('book_request_alerts.email_moved')).toBe(false);
  });
});
