import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import { recapVoicePreferences, type RecapVoicePreferenceRow } from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

/** Fork. Each person's own recap voice. */
@Injectable()
export class RecapVoiceRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async find(userId: number): Promise<RecapVoicePreferenceRow | null> {
    const [row] = await this.db.select().from(recapVoicePreferences).where(eq(recapVoicePreferences.userId, userId)).limit(1);
    return row ?? null;
  }

  async save(userId: number, providerId: number, voiceId: string): Promise<void> {
    await this.db
      .insert(recapVoicePreferences)
      .values({ userId, providerId, voiceId })
      .onConflictDoUpdate({ target: recapVoicePreferences.userId, set: { providerId, voiceId, updatedAt: new Date() } });
  }

  async clear(userId: number): Promise<void> {
    await this.db.delete(recapVoicePreferences).where(eq(recapVoicePreferences.userId, userId));
  }
}
