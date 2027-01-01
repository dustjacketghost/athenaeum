import { Inject, Injectable } from '@nestjs/common';
import { eq, sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { ROMANCE_IO_PROVIDER_KEY, type RomanceIoCheckOutcome } from '@bookorbit/types';

import { DB } from '../../../db';
import * as schema from '../../../db/schema';
import { bookExplicitFlags, romanceIoChecks, type NewRomanceIoCheckRow, type RomanceIoCheckRow } from '../../../db/schema';

type Db = NodePgDatabase<typeof schema>;

export interface RomanceIoDueBook {
  bookId: number;
  title: string;
  authors: string[];
  /** The Romance.io id saved on the book itself, which someone chose. */
  chosenId: string | null;
  /** The id an earlier look found. The book's title may have been corrected since. */
  foundId: string | null;
  /** How its saved check stood, so an answer that arrives after someone changed it can be told apart. */
  seen: string | null;
}

export type RomanceIoFlagChange = 'marked' | 'cleared' | null;

/** How many days each answer is trusted before the book is looked up again. */
const RECHECK_AFTER_DAYS: Record<RomanceIoCheckOutcome, number> = { level: 90, no_level: 30, no_match: 60, failed: 1 };

/**
 * Books whose explicit flag Romance.io may still decide: nothing else has decided, and it has not
 * marked them already. Without an author a match cannot be told apart, and Romance.io has no comics.
 */
function undecided(alsoMarked: boolean): SQL {
  return sql`
    b.status = 'present'
    and coalesce(m.title, '') <> ''
    and exists (select 1 from book_authors ba where ba.book_id = b.id)
    and not exists (select 1 from comic_metadata cm where cm.book_id = b.id)
    and (e.book_id is null or (e.source = 'romance_io' ${alsoMarked ? sql`` : sql`and not e.explicit`}))
  `;
}

const CHECK_STATE = sql`(extract(epoch from romance_io_checks.checked_at)::text || '/' || coalesce(extract(epoch from romance_io_checks.ignored_at)::text, ''))`;

/** Fork: which books were looked up on Romance.io, and the flags its spice levels set. */
@Injectable()
export class RomanceIoChecksRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async find(bookId: number): Promise<RomanceIoCheckRow | null> {
    const [row] = await this.db.select().from(romanceIoChecks).where(eq(romanceIoChecks.bookId, bookId)).limit(1);
    return row ?? null;
  }

  /** The next books to look up, those never looked up first, newest first. */
  async findDue(limit: number): Promise<RomanceIoDueBook[]> {
    const stale = sql`(${sql.join(
      Object.entries(RECHECK_AFTER_DAYS).map(
        ([outcome, days]) => sql`(c.outcome = ${outcome} and c.checked_at < now() - make_interval(days => ${days}::int))`,
      ),
      sql` or `,
    )})`;
    // An id someone chose since the last look is asked for straight away, whatever that look found.
    const newlyChosen = sql`(p.external_id is distinct from c.romance_io_id and p.updated_at > c.checked_at)`;
    const result = await this.db.execute<{
      book_id: number;
      title: string;
      authors: string[];
      chosen_id: string | null;
      found_id: string | null;
      seen: string | null;
    }>(sql`
      select b.id as book_id, m.title, p.external_id as chosen_id, c.romance_io_id as found_id,
        (select ${CHECK_STATE} from romance_io_checks where romance_io_checks.book_id = b.id) as seen,
        (select array_agg(a.name order by ba.display_order) from book_authors ba join authors a on a.id = ba.author_id where ba.book_id = b.id) as authors
      from books b
      join book_metadata m on m.book_id = b.id
      left join book_explicit_flags e on e.book_id = b.id
      left join romance_io_checks c on c.book_id = b.id
      left join book_provider_ids p on p.book_id = b.id and p.provider = ${ROMANCE_IO_PROVIDER_KEY}
      where ${undecided(false)} and (c.book_id is null or (c.ignored_at is null and ${stale}) or ${newlyChosen})
      order by c.checked_at asc nulls first, b.id desc
      limit ${limit}
    `);
    return result.rows.map((row) => ({
      bookId: Number(row.book_id),
      title: row.title,
      authors: row.authors,
      chosenId: row.chosen_id,
      foundId: row.found_id,
      seen: row.seen,
    }));
  }

  async counts(): Promise<{ checked: number; total: number; marked: number }> {
    const result = await this.db.execute<{ checked: number; total: number; marked: number }>(sql`
      select count(*)::int as total,
        (count(*) filter (where c.outcome <> 'failed'))::int as checked,
        (count(*) filter (where e.explicit))::int as marked
      from books b
      join book_metadata m on m.book_id = b.id
      left join book_explicit_flags e on e.book_id = b.id
      left join romance_io_checks c on c.book_id = b.id
      where ${undecided(true)}
    `);
    const [row] = result.rows;
    return { checked: Number(row?.checked ?? 0), total: Number(row?.total ?? 0), marked: Number(row?.marked ?? 0) };
  }

  /**
   * Stores what a look found and makes Romance.io's flag on the book match it, both or neither: a
   * saved check is not looked at again for weeks. A look that failed keeps the level read earlier.
   * With `asked`, nothing is stored when someone linked, ignored or edited the book during the look.
   */
  async record(
    row: NewRomanceIoCheckRow,
    fromLevel: number | null,
    asked?: Pick<RomanceIoDueBook, 'chosenId' | 'seen'>,
  ): Promise<RomanceIoFlagChange> {
    const failed = row.outcome === 'failed';
    const save = sql`
      insert into romance_io_checks (book_id, outcome, romance_io_id, level, label, checked_at)
      select b.id, ${row.outcome}, ${row.romanceIoId ?? null}, ${row.level ?? null}::real, ${row.label ?? null}, now()
      from books b where b.id = ${row.bookId}
        ${asked ? sql`and (select p.external_id from book_provider_ids p where p.book_id = b.id and p.provider = ${ROMANCE_IO_PROVIDER_KEY}) is not distinct from ${asked.chosenId}::text` : sql``}
      on conflict (book_id) do update set
        outcome = excluded.outcome,
        checked_at = excluded.checked_at,
        ignored_at = case when excluded.romance_io_id is null then romance_io_checks.ignored_at end
        ${failed ? sql`` : sql`, romance_io_id = excluded.romance_io_id, level = excluded.level, label = excluded.label`}
        ${asked ? sql`where ${CHECK_STATE} = ${asked.seen}::text` : sql``}
      returning book_id
    `;
    return this.db.transaction(async (tx) => {
      const saved = await tx.execute(save);
      if (saved.rows.length === 0 || failed || fromLevel === null) return null;
      const marked = await tx.execute(this.markSql(fromLevel, sql`c.book_id = ${row.bookId}`));
      if (marked.rows.length > 0) return 'marked';
      const cleared = await tx.execute(this.clearSql(fromLevel, sql`book_id = ${row.bookId}`));
      return cleared.rows.length > 0 ? 'cleared' : null;
    });
  }

  /**
   * Makes Romance.io's flags match the level that marks books: marks undecided books at or above it
   * and takes the flag off those below. Null marks nothing. Flags set by a person, by scene skip or
   * by the book's own file are never touched. A cleared flag keeps its row, so the folder's
   * metadata.json cannot bring it back.
   */
  async applyLevel(fromLevel: number | null): Promise<{ marked: number[]; cleared: number[] }> {
    return this.db.transaction(async (tx) => {
      const cleared = await tx.execute<{ book_id: number }>(this.clearSql(fromLevel, sql`true`));
      const marked = fromLevel === null ? null : await tx.execute<{ book_id: number }>(this.markSql(fromLevel, sql`true`));
      return { cleared: idsOf(cleared.rows), marked: idsOf(marked?.rows ?? []) };
    });
  }

  private clearSql(fromLevel: number | null, which: SQL): SQL {
    return sql`
      update ${bookExplicitFlags} set explicit = false, updated_at = now()
      where source = 'romance_io' and explicit and ${which}
        ${fromLevel === null ? sql`` : sql`and not exists (select 1 from romance_io_checks c where c.book_id = ${bookExplicitFlags.bookId} and c.level >= ${fromLevel})`}
      returning book_id
    `;
  }

  private markSql(fromLevel: number, which: SQL): SQL {
    return sql`
      insert into book_explicit_flags (book_id, explicit, source)
      select c.book_id, true, 'romance_io' from romance_io_checks c where c.level >= ${fromLevel} and ${which}
      on conflict (book_id) do update set explicit = true, updated_at = now()
        where book_explicit_flags.source = 'romance_io' and not book_explicit_flags.explicit
      returning book_id
    `;
  }
}

function idsOf(rows: readonly { book_id: number }[]): number[] {
  return rows.map((row) => Number(row.book_id));
}
