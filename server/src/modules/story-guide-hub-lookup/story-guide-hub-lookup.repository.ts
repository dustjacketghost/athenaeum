import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import type { HubLookupBook } from './story-guide-hub-lookup.parse';

type Db = NodePgDatabase<typeof schema>;

/** A hub search names a book by its title and first author; the rest of the credits only judge matches. */
const MAX_AUTHORS = 5;

@Injectable()
export class StoryGuideHubLookupRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** The book's title, authors in credit order and ISBNs, or null when it has no title to search for. */
  async lookupBook(bookId: number): Promise<HubLookupBook | null> {
    const result = await this.db.execute<{ title: string | null; isbn13: string | null; isbn10: string | null; authors: string[] | null }>(sql`
      select m.title, m.isbn13, m.isbn10,
        array(
          select a.name from book_authors ba
          join authors a on a.id = ba.author_id
          where ba.book_id = m.book_id
          order by ba.display_order, a.id
          limit ${MAX_AUTHORS}
        ) as authors
      from book_metadata m
      where m.book_id = ${bookId}`);
    const row = result.rows[0];
    const title = row?.title?.trim();
    if (!row || !title) return null;
    const isbns = [row.isbn13, row.isbn10].map((isbn) => isbn?.replace(/[^0-9Xx]/g, '') ?? '').filter((isbn) => isbn.length >= 10);
    return { title, authors: row.authors ?? [], isbns };
  }
}
