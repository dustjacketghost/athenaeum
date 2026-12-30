import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ChannelOnlyEvent, NotificationType, type ChannelEvents } from '@bookorbit/types';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { AppSettingsService } from '../app-settings/app-settings.service';
import { SystemMailService } from '../email/system-mail.service';
import { ForkChannelImport, type ImportedChannel } from '../notification/channels/fork-channel-import.service';
import { RequestCredentialService } from './request-credential.service';

const EVENT = 'book_request.alerts_move';
const CHANNEL_NAME = 'Request alerts';

/** The settings of the fork's own request alerts. They stay as they were, so an older version put back still finds them. */
const KEYS = {
  DISCORD_ENABLED: 'book_request_alerts.discord_enabled',
  DISCORD_WEBHOOK: 'book_request_alerts.discord_webhook_enc',
  EMAIL_ENABLED: 'book_request_alerts.email_enabled',
  EMAIL_TO: 'book_request_alerts.email_to',
  INCLUDE_ADMIN_REQUESTS: 'book_request_alerts.include_admin_requests',
  DISCORD_MOVED: 'book_request_alerts.discord_moved',
  EMAIL_MOVED: 'book_request_alerts.email_moved',
} as const;

type Outcome = 'moved' | 'nothing_to_move' | 'no_mail_server' | 'no_room';

/**
 * Fork. The fork had request alerts of its own before upstream had notification channels. Once, at
 * start, what was set up there becomes a shared channel that tells of the same: new requests, and
 * those that needed no approval.
 */
@Injectable()
export class RequestAlertsMoveService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RequestAlertsMoveService.name);

  constructor(
    private readonly appSettings: AppSettingsService,
    private readonly credentials: RequestCredentialService,
    private readonly systemMail: SystemMailService,
    private readonly channels: ForkChannelImport,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const stored = await this.attempt('settings', () => this.appSettings.getValues(Object.values(KEYS)));
    if (!stored) return;
    const events = alertEvents(stored.get(KEYS.INCLUDE_ADMIN_REQUESTS) === 'true');
    if (stored.get(KEYS.DISCORD_MOVED) !== 'true') await this.move('discord', KEYS.DISCORD_MOVED, () => this.moveDiscord(stored, events));
    if (stored.get(KEYS.EMAIL_MOVED) !== 'true') await this.move('email', KEYS.EMAIL_MOVED, () => this.moveEmail(stored, events));
  }

  /** Marked as done only when it worked out, so a fault is tried again at the next start. */
  private async move(service: string, doneKey: string, run: () => Promise<Outcome>): Promise<void> {
    await this.attempt(service, async () => {
      const outcome = await run();
      await this.appSettings.setValue(doneKey, 'true');
      if (outcome !== 'nothing_to_move')
        this.logger.log(`[${EVENT}] [end] service=${service} outcome=${outcome} - request alerts moved to a channel`);
    });
  }

  private async moveDiscord(stored: ReadonlyMap<string, string>, events: ChannelEvents): Promise<Outcome> {
    const sealed = stored.get(KEYS.DISCORD_WEBHOOK);
    if (!sealed) return 'nothing_to_move';
    const url = this.credentials.decrypt(sealed);
    return this.add({ service: 'discord', name: CHANNEL_NAME, events, status: statusOf(stored.get(KEYS.DISCORD_ENABLED)), discord: { url } });
  }

  private async moveEmail(stored: ReadonlyMap<string, string>, events: ChannelEvents): Promise<Outcome> {
    const addresses = parseEmails(stored.get(KEYS.EMAIL_TO));
    if (addresses.length === 0) return 'nothing_to_move';
    const mailServerId = await this.systemMail.providerId();
    if (mailServerId === null) return 'no_mail_server';
    const status = statusOf(stored.get(KEYS.EMAIL_ENABLED));
    return this.add({ service: 'email', name: CHANNEL_NAME, events, status, email: { mailServerId, addresses } });
  }

  private async add(channel: ImportedChannel): Promise<Outcome> {
    return (await this.channels.addShared(channel)) === null ? 'no_room' : 'moved';
  }

  private async attempt<T>(what: string, run: () => Promise<T>): Promise<T | null> {
    const startedAt = Date.now();
    try {
      return await run();
    } catch (error) {
      this.logger.warn(
        `[${EVENT}] [fail] service=${what} durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - request alerts not moved, trying again at the next start`,
      );
      return null;
    }
  }
}

function alertEvents(includeAdminRequests: boolean): ChannelEvents {
  return {
    preset: 'custom',
    requestEvents: [NotificationType.BookRequestSubmitted, ChannelOnlyEvent.BookRequestAutoApproved],
    levels: {},
    newBooks: 'off',
    ...(includeAdminRequests ? {} : { skipAdminRequests: true }),
  };
}

const statusOf = (enabled: string | undefined): 'active' | 'off' => (enabled === 'true' ? 'active' : 'off');

function parseEmails(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string' && value.length > 0) : [];
  } catch {
    return [];
  }
}
