import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, gt, inArray, max, ne, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import {
  bookGenres,
  bookMetadata,
  bookTags,
  books,
  genres,
  tags,
  taxonomyListWords,
  taxonomyTranslations,
  taxonomyWaitingBooks,
  type TaxonomyListWordRow,
  type TaxonomyTranslationRow,
} from '../../db/schema';
import type { BookWords } from './taxonomy-tidy';
import type { WaitingWord } from './taxonomy-resolver';
import { taxonomyKey } from './taxonomy-resolver';

type Db = NodePgDatabase<typeof schema>;
type Executor = Pick<Db, 'insert'>;
export type TaxonomyTx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Rows per statement, well under Postgres's bound parameter limit. */
const BATCH = 1000;

export interface WaitingWordSummary {
  wordKey: string;
  word: string;
  books: number;
  choices: string[] | null;
}

@Injectable()
export class TaxonomyListsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  transaction<T>(work: (tx: TaxonomyTx) => Promise<T>): Promise<T> {
    return this.db.transaction(work);
  }

  /** Tag names someone's content restrictions use, lower-cased. */
  async restrictedTagNames(): Promise<Set<string>> {
    const rows = await this.db
      .selectDistinct({ name: sql<string>`lower(${tags.name})` })
      .from(schema.userContentFilterTags)
      .innerJoin(tags, eq(schema.userContentFilterTags.tagId, tags.id));
    return new Set(rows.map((row) => row.name));
  }

  async words(): Promise<TaxonomyListWordRow[]> {
    return this.db
      .select()
      .from(taxonomyListWords)
      .orderBy(asc(sql`lower(${taxonomyListWords.name})`));
  }

  async translations(): Promise<TaxonomyTranslationRow[]> {
    return this.db
      .select()
      .from(taxonomyTranslations)
      .orderBy(asc(sql`lower(${taxonomyTranslations.word})`));
  }

  async isEmpty(): Promise<boolean> {
    const [words] = await this.db.select({ n: count() }).from(taxonomyListWords);
    const [translations] = await this.db.select({ n: count() }).from(taxonomyTranslations);
    return Number(words?.n ?? 0) === 0 && Number(translations?.n ?? 0) === 0;
  }

  async seed(
    words: { name: string; kind: string; group?: string | null }[],
    translations: { word: string; action: string; targets: string[] }[],
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (let at = 0; at < words.length; at += BATCH) {
        await tx
          .insert(taxonomyListWords)
          .values(words.slice(at, at + BATCH))
          .onConflictDoNothing();
      }
      for (let at = 0; at < translations.length; at += BATCH) {
        await tx
          .insert(taxonomyTranslations)
          .values(translations.slice(at, at + BATCH))
          .onConflictDoNothing();
      }
    });
  }

  /**
   * Files ungrouped tags under the starting groups, matching names ignoring case. Tags someone has
   * grouped already, or that the starting lists do not know, are left alone.
   */
  async fillTagGroups(groups: ReadonlyMap<string, string>): Promise<number> {
    if (groups.size === 0) return 0;
    const entries = [...groups.entries()];
    const keys = sql.join(
      entries.map(([key]) => sql`${key}`),
      sql`, `,
    );
    const cases = sql.join(
      entries.map(([key, group]) => sql`when ${key} then ${group}`),
      sql` `,
    );
    const rows = await this.db
      .update(taxonomyListWords)
      .set({ group: sql`case lower(${taxonomyListWords.name}) ${cases} end` })
      .where(and(eq(taxonomyListWords.kind, 'tag'), sql`${taxonomyListWords.group} is null`, sql`lower(${taxonomyListWords.name}) in (${keys})`))
      .returning({ id: taxonomyListWords.id });
    return rows.length;
  }

  async findWordByName(name: string, exceptId?: number): Promise<TaxonomyListWordRow | null> {
    const sameName = eq(sql`lower(${taxonomyListWords.name})`, name.toLowerCase());
    const [row] = await this.db
      .select()
      .from(taxonomyListWords)
      .where(exceptId === undefined ? sameName : and(sameName, ne(taxonomyListWords.id, exceptId)))
      .limit(1);
    return row ?? null;
  }

  async findWord(id: number): Promise<TaxonomyListWordRow | null> {
    const [row] = await this.db.select().from(taxonomyListWords).where(eq(taxonomyListWords.id, id)).limit(1);
    return row ?? null;
  }

  async addWord(name: string, kind: string, group: string | null = null): Promise<TaxonomyListWordRow> {
    const [row] = await this.db.insert(taxonomyListWords).values({ name, kind, group }).returning();
    return row!;
  }

  /** Renames a list word and every translation that points at it, together. */
  async updateWord(
    id: number,
    values: { name?: string; kind?: string; group?: string | null },
    previousName: string,
  ): Promise<TaxonomyListWordRow | null> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.update(taxonomyListWords).set(values).where(eq(taxonomyListWords.id, id)).returning();
      if (row && values.name && values.name !== previousName) {
        await tx
          .update(taxonomyTranslations)
          .set({
            targets: sql`array(select case when lower(t) = lower(${previousName}) then ${values.name} else t end from unnest(${taxonomyTranslations.targets}) as t)`,
          })
          .where(sql`exists (select 1 from unnest(${taxonomyTranslations.targets}) as t where lower(t) = lower(${previousName}))`);
      }
      return row ?? null;
    });
  }

  async translationsTargeting(name: string, limit: number): Promise<string[]> {
    const rows = await this.db
      .select({ word: taxonomyTranslations.word })
      .from(taxonomyTranslations)
      .where(sql`exists (select 1 from unnest(${taxonomyTranslations.targets}) as t where lower(t) = lower(${name}))`)
      .orderBy(taxonomyTranslations.word)
      .limit(limit);
    return rows.map((row) => row.word);
  }

  async deleteWord(id: number): Promise<boolean> {
    const rows = await this.db.delete(taxonomyListWords).where(eq(taxonomyListWords.id, id)).returning({ id: taxonomyListWords.id });
    return rows.length > 0;
  }

  async findTranslationByWord(word: string): Promise<TaxonomyTranslationRow | null> {
    const [row] = await this.db
      .select()
      .from(taxonomyTranslations)
      .where(eq(sql`lower(${taxonomyTranslations.word})`, word.toLowerCase()))
      .limit(1);
    return row ?? null;
  }

  async saveTranslation(word: string, action: string, targets: string[]): Promise<TaxonomyTranslationRow> {
    const existing = await this.findTranslationByWord(word);
    if (existing) {
      const [row] = await this.db
        .update(taxonomyTranslations)
        .set({ word, action, targets })
        .where(eq(taxonomyTranslations.id, existing.id))
        .returning();
      return row!;
    }
    const [row] = await this.db.insert(taxonomyTranslations).values({ word, action, targets }).returning();
    return row!;
  }

  async deleteTranslation(id: number): Promise<boolean> {
    const rows = await this.db.delete(taxonomyTranslations).where(eq(taxonomyTranslations.id, id)).returning({ id: taxonomyTranslations.id });
    return rows.length > 0;
  }

  async recordWaiting(bookId: number, words: readonly WaitingWord[], executor: Executor = this.db): Promise<void> {
    if (words.length === 0) return;
    await executor
      .insert(taxonomyWaitingBooks)
      .values(words.map((entry) => ({ wordKey: taxonomyKey(entry.word), word: entry.word, bookId, choices: entry.choices })))
      .onConflictDoNothing();
  }

  async waitingSummary(limit: number): Promise<{ words: WaitingWordSummary[]; total: number }> {
    const rows = await this.db
      .select({
        wordKey: taxonomyWaitingBooks.wordKey,
        word: max(taxonomyWaitingBooks.word),
        books: count(),
        choices: sql<string[] | null>`(array_agg(${taxonomyWaitingBooks.choices}) filter (where ${taxonomyWaitingBooks.choices} is not null))[1]`,
      })
      .from(taxonomyWaitingBooks)
      .groupBy(taxonomyWaitingBooks.wordKey)
      .orderBy(desc(count()), asc(taxonomyWaitingBooks.wordKey))
      .limit(limit);
    const [total] = await this.db.select({ n: sql<number>`count(distinct ${taxonomyWaitingBooks.wordKey})` }).from(taxonomyWaitingBooks);
    return {
      words: rows.map((row) => ({ wordKey: row.wordKey, word: row.word ?? row.wordKey, books: Number(row.books), choices: row.choices ?? null })),
      total: Number(total?.n ?? 0),
    };
  }

  async waitingBooks(wordKey: string, limit: number): Promise<{ bookId: number; title: string | null }[]> {
    return this.db
      .select({ bookId: taxonomyWaitingBooks.bookId, title: bookMetadata.title })
      .from(taxonomyWaitingBooks)
      .leftJoin(bookMetadata, eq(bookMetadata.bookId, taxonomyWaitingBooks.bookId))
      .where(eq(taxonomyWaitingBooks.wordKey, wordKey))
      .orderBy(asc(bookMetadata.title), asc(taxonomyWaitingBooks.bookId))
      .limit(limit);
  }

  async waitingWord(wordKey: string): Promise<string | null> {
    const [row] = await this.db
      .select({ word: taxonomyWaitingBooks.word })
      .from(taxonomyWaitingBooks)
      .where(eq(taxonomyWaitingBooks.wordKey, wordKey))
      .limit(1);
    return row?.word ?? null;
  }

  async waitingBookIds(wordKey: string): Promise<number[]> {
    const rows = await this.db
      .select({ bookId: taxonomyWaitingBooks.bookId })
      .from(taxonomyWaitingBooks)
      .where(eq(taxonomyWaitingBooks.wordKey, wordKey))
      .orderBy(asc(taxonomyWaitingBooks.bookId));
    return rows.map((row) => row.bookId);
  }

  async clearWaiting(wordKey: string, bookIds?: readonly number[]): Promise<number> {
    if (bookIds && bookIds.length === 0) return 0;
    let cleared = 0;
    if (!bookIds) {
      const rows = await this.db
        .delete(taxonomyWaitingBooks)
        .where(eq(taxonomyWaitingBooks.wordKey, wordKey))
        .returning({ id: taxonomyWaitingBooks.bookId });
      return rows.length;
    }
    for (let at = 0; at < bookIds.length; at += BATCH) {
      const rows = await this.db
        .delete(taxonomyWaitingBooks)
        .where(and(eq(taxonomyWaitingBooks.wordKey, wordKey), inArray(taxonomyWaitingBooks.bookId, bookIds.slice(at, at + BATCH))))
        .returning({ id: taxonomyWaitingBooks.bookId });
      cleared += rows.length;
    }
    return cleared;
  }

  async countBooks(): Promise<number> {
    const [row] = await this.db.select({ n: count() }).from(books);
    return Number(row?.n ?? 0);
  }

  /** The next page of book ids, in id order, for a pass that can stop and pick up again. */
  async bookIdsAfter(afterId: number, limit: number): Promise<number[]> {
    const rows = await this.db.select({ id: books.id }).from(books).where(gt(books.id, afterId)).orderBy(asc(books.id)).limit(limit);
    return rows.map((row) => row.id);
  }

  /** Each book's genre and tag names. Books with neither are left out. */
  async bookWords(bookIds: readonly number[]): Promise<Map<number, BookWords>> {
    const out = new Map<number, BookWords>();
    if (bookIds.length === 0) return out;
    const entry = (bookId: number) => {
      let words = out.get(bookId);
      if (!words) {
        words = { genres: [], tags: [] };
        out.set(bookId, words);
      }
      return words;
    };
    for (let at = 0; at < bookIds.length; at += BATCH) {
      const slice = bookIds.slice(at, at + BATCH);
      const [genreRows, tagRows] = await Promise.all([
        this.db
          .select({ bookId: bookGenres.bookId, name: genres.name })
          .from(bookGenres)
          .innerJoin(genres, eq(genres.id, bookGenres.genreId))
          .where(inArray(bookGenres.bookId, slice)),
        this.db
          .select({ bookId: bookTags.bookId, name: tags.name })
          .from(bookTags)
          .innerJoin(tags, eq(tags.id, bookTags.tagId))
          .where(inArray(bookTags.bookId, slice)),
      ]);
      for (const row of genreRows) entry(row.bookId).genres.push(row.name);
      for (const row of tagRows) entry(row.bookId).tags.push(row.name);
    }
    return out;
  }

  async touchBooks(bookIds: readonly number[], executor: Pick<Db, 'update'> = this.db): Promise<void> {
    const unique = [...new Set(bookIds)];
    const updatedAt = new Date();
    for (let at = 0; at < unique.length; at += BATCH) {
      await executor
        .update(books)
        .set({ updatedAt })
        .where(inArray(books.id, unique.slice(at, at + BATCH)));
    }
  }
}
