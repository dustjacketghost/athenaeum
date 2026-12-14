import { integer, pgTable, timestamp, varchar } from 'drizzle-orm/pg-core';

import { users } from './auth';
import { ttsProviders } from './tts';

/**
 * Fork. The voice one person picked for the app's recaps and "Listen" buttons, apart from their
 * read-aloud voice. No row, or a provider that was removed, means the read-aloud voice is used.
 */
export const recapVoicePreferences = pgTable('recap_voice_preferences', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  providerId: integer('provider_id').references(() => ttsProviders.id, { onDelete: 'set null' }),
  voiceId: varchar('voice_id', { length: 200 }),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdateFn(() => new Date()),
});

export type RecapVoicePreferenceRow = typeof recapVoicePreferences.$inferSelect;
