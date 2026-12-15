import { sql } from 'drizzle-orm';
import { index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';

import { books } from './books';

/** Fork. The approved genre and tag words. Age groups have their own table. */
export const taxonomyListWords = pgTable(
  'taxonomy_list_words',
  {
    id: serial('id').primaryKey(),
    name: varchar('name', { length: 120 }).notNull(),
    /** 'genre' or 'tag'. */
    kind: varchar('kind', { length: 16 }).notNull(),
    /** For tags: the heading the pickers file it under, such as "Romance tropes". Null for none. */
    group: varchar('group_name', { length: 60 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('taxonomy_list_words_name_lower_uidx').on(sql`lower(${t.name})`), index('taxonomy_list_words_kind_idx').on(t.kind)],
);

/**
 * Fork. What to do with a word from a provider or a file that is not on a list: use other list
 * words or an age group instead ('same'), choose among them from the book's other words ('pick'),
 * or leave it out ('drop').
 */
export const taxonomyTranslations = pgTable(
  'taxonomy_translations',
  {
    id: serial('id').primaryKey(),
    word: varchar('word', { length: 200 }).notNull(),
    action: varchar('action', { length: 16 }).notNull(),
    targets: text('targets')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('taxonomy_translations_word_lower_uidx').on(sql`lower(${t.word})`)],
);

/** Fork. Words a book brought that no list or translation covers yet, kept until an admin decides. */
export const taxonomyWaitingBooks = pgTable(
  'taxonomy_waiting_books',
  {
    /** The word in lower case with single spaces. */
    wordKey: varchar('word_key', { length: 200 }).notNull(),
    word: varchar('word', { length: 200 }).notNull(),
    bookId: integer('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    /** For a 'pick' word, the list words it could become. */
    choices: jsonb('choices').$type<string[]>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.wordKey, t.bookId] }), index('taxonomy_waiting_books_book_id_idx').on(t.bookId)],
);

export type TaxonomyListWordRow = typeof taxonomyListWords.$inferSelect;
export type TaxonomyTranslationRow = typeof taxonomyTranslations.$inferSelect;
export type TaxonomyWaitingBookRow = typeof taxonomyWaitingBooks.$inferSelect;
