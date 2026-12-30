import { Injectable } from '@nestjs/common';
import { CHANNEL_LIMITS, DEFAULT_LOCALE, type ChannelDestinationInput, type ChannelEvents, type ChannelService } from '@bookorbit/types';

import { ChannelDestinations, columnsOf } from './channel-destinations.service';
import { ChannelSetup } from './channel-setup.service';
import { ChannelSignals } from './channel-signals.service';
import { NotificationChannelRepository } from './notification-channel.repository';

export interface ImportedChannel extends ChannelDestinationInput {
  service: ChannelService;
  name: string;
  events: ChannelEvents;
  status: 'active' | 'off';
}

/** Fork. Adds a shared channel from settings the server already had, where no admin is there to press Save. */
@Injectable()
export class ForkChannelImport {
  constructor(
    private readonly channels: NotificationChannelRepository,
    private readonly destinations: ChannelDestinations,
    private readonly setup: ChannelSetup,
    private readonly signals: ChannelSignals,
  ) {}

  /** The id of the new channel, or null when there is no room for another. Throws for a destination its service does not take. */
  async addShared({ service, name, events, status, ...destination }: ImportedChannel): Promise<number | null> {
    const { config, secrets } = await this.setup.adapterFor(service).configure(destination, null);
    const row = await this.channels.create(
      null,
      { service, name, ...columnsOf(config), secretsEnc: await this.destinations.seal(secrets), events, status, locale: DEFAULT_LOCALE },
      CHANNEL_LIMITS.shared,
    );
    if (typeof row === 'string') return null;
    this.signals.changed();
    return row.id;
  }
}
