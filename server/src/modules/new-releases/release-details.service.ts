import { Injectable, Logger, NotFoundException, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DEFAULT_NEW_RELEASE_RETENTION_DAYS, type NewReleaseDetails } from '@bookorbit/types';

import type { StoredReleaseDetails } from '../../db/schema';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { NewReleasesRepository, type UpcomingReleaseRow } from './new-releases.repository';
import { languageFilterOf, NewReleasesService, providerIdsOf } from './new-releases.service';
import { ReleaseSourcesService, SOURCE_PACE_MS } from './release-sources.service';

const EVENT = 'new_releases.details';
const HOUR_MS = 60 * 60 * 1000;
const FRESH_DAYS = 7;
/** Nothing found yet is asked again sooner, since sites fill a page in as the date nears. */
const EMPTY_FRESH_DAYS = 1;
/** After a site could not answer, a book with nothing to show waits this long before the next look. */
const FAILED_RETRY_MS = HOUR_MS;
const BATCH_SIZE = 50;
/** After this many books in a row that no site could answer for, the pass leaves the rest to the next hour. */
const FAILURES_BEFORE_STOP = 5;
/** Lets the server finish starting before the first pass. */
const START_DELAY_MS = 2 * 60 * 1000;

interface Look {
  details: NewReleaseDetails;
  /** A site could not answer and no other site had a summary. */
  unanswered: boolean;
}

function detailsOf({ description, narrators, durationSeconds }: NewReleaseDetails): NewReleaseDetails {
  return { description, narrators, durationSeconds };
}

function isFresh(kept: StoredReleaseDetails, now: number): boolean {
  const days = kept.description ? FRESH_DAYS : EMPTY_FRESH_DAYS;
  return now - Date.parse(kept.checkedAt) < days * 24 * HOUR_MS;
}

/** A time that makes details due again after `ms`, given how long they normally count as fresh. */
function checkedAtForRetry(now: number, freshDays: number, ms: number): number {
  return now - freshDays * 24 * HOUR_MS + ms;
}

function errorFields(error: unknown): string {
  return `errorClass=${error instanceof Error ? error.name : 'UnknownError'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}"`;
}

/**
 * Fork: the summary, narrators and length on a Coming soon card. A slow background pass looks them
 * up ahead of time for every book on somebody's list, and what it finds is kept for everybody, so a
 * card only waits for the book sites when its book is newer than the last pass.
 */
@Injectable()
export class ReleaseDetailsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ReleaseDetailsService.name);
  private readonly looking = new Map<number, Promise<Look>>();
  private pass: Promise<void> | null = null;
  private startTimer: NodeJS.Timeout | null = null;
  private stopping = false;
  private paceMs = SOURCE_PACE_MS;

  constructor(
    private readonly repository: NewReleasesRepository,
    private readonly sources: ReleaseSourcesService,
    private readonly newReleases: NewReleasesService,
  ) {}

  setPaceForTesting(paceMs: number): void {
    this.paceMs = paceMs;
  }

  onApplicationBootstrap(): void {
    this.startTimer = setTimeout(() => void this.preload(), START_DELAY_MS);
    this.startTimer.unref();
  }

  onModuleDestroy(): void {
    this.stopping = true;
    if (this.startTimer) clearTimeout(this.startTimer);
  }

  /** What a card shows. A kept summary is shown at once however old it is; the pass renews it. */
  async get(releaseId: number, now: number = Date.now()): Promise<NewReleaseDetails> {
    const release = await this.repository.findReleaseById(releaseId);
    if (!release) throw new NotFoundException('Release not found');
    const kept = release.details;
    if (kept && (kept.description || isFresh(kept, now))) return detailsOf(kept);
    return (await this.lookUp(release, now)).details;
  }

  @Cron('0 5 * * * *')
  async runScheduled(): Promise<void> {
    await this.preload();
  }

  preload(): Promise<void> {
    this.pass ??= this.run().finally(() => {
      this.pass = null;
    });
    return this.pass;
  }

  private async run(): Promise<void> {
    const startedAt = Date.now();
    const totals = { looked: 0, found: 0, unanswered: 0 };
    let failuresInARow = 0;
    try {
      let ids = await this.findDue();
      if (ids.length === 0) return;
      this.logger.log(`[${EVENT}_preload] [start] - looking up book details ahead of time`);
      while (ids.length > 0 && failuresInARow < FAILURES_BEFORE_STOP) {
        for (const id of ids) {
          if (this.stopping || failuresInARow >= FAILURES_BEFORE_STOP) break;
          const release = await this.repository.findReleaseById(id);
          if (!release) continue;
          const { details, unanswered } = await this.lookUp(release, Date.now());
          totals.looked += 1;
          if (details.description) totals.found += 1;
          if (unanswered) totals.unanswered += 1;
          failuresInARow = unanswered ? failuresInARow + 1 : 0;
          await new Promise((resolve) => setTimeout(resolve, this.paceMs));
        }
        if (this.stopping) break;
        ids = await this.findDue();
      }
      this.logger.log(
        `[${EVENT}_preload] [end] durationMs=${Date.now() - startedAt} looked=${totals.looked} found=${totals.found} unanswered=${totals.unanswered} stoppedEarly=${failuresInARow >= FAILURES_BEFORE_STOP} - book details pass ended`,
      );
    } catch (error) {
      this.logger.error(
        `[${EVENT}_preload] [fail] durationMs=${Date.now() - startedAt} looked=${totals.looked} ${errorFields(error)} - book details pass stopped`,
      );
    }
  }

  private async findDue(): Promise<number[]> {
    const { hardcover, audible, google } = await this.sources.status();
    if (!hardcover && !audible && !google) return [];
    return this.repository.findDueDetails(BATCH_SIZE, {
      retentionDays: DEFAULT_NEW_RELEASE_RETENTION_DAYS,
      freshDays: FRESH_DAYS,
      emptyFreshDays: EMPTY_FRESH_DAYS,
      ...languageFilterOf(await this.newReleases.serverSettings()),
    });
  }

  /** One look per book at a time: a card opened while the pass is on the same book shares its answer. */
  private lookUp(release: UpcomingReleaseRow, now: number): Promise<Look> {
    const running = this.looking.get(release.id);
    if (running) return running;
    const look = this.ask(release, now).finally(() => this.looking.delete(release.id));
    this.looking.set(release.id, look);
    return look;
  }

  private async ask(release: UpcomingReleaseRow, now: number): Promise<Look> {
    const startedAt = Date.now();
    const kept = release.details;
    const { details: found, failed } = await this.sources.details(providerIdsOf(release.sources));
    // A site that could not answer never replaces what an earlier look found.
    const details: NewReleaseDetails = failed
      ? {
          description: found.description ?? kept?.description ?? null,
          narrators: found.narrators.length > 0 ? found.narrators : (kept?.narrators ?? []),
          durationSeconds: found.durationSeconds ?? kept?.durationSeconds ?? null,
        }
      : found;
    let checkedAt = now;
    if (failed) {
      checkedAt = details.description ? checkedAtForRetry(now, FRESH_DAYS, 24 * HOUR_MS) : checkedAtForRetry(now, EMPTY_FRESH_DAYS, FAILED_RETRY_MS);
    }
    await this.repository.saveDetails(release.id, { ...details, checkedAt: new Date(checkedAt).toISOString() });
    this.logger.debug(
      `[${EVENT}] [end] releaseId=${release.id} durationMs=${Date.now() - startedAt} hasDescription=${details.description !== null} narrators=${details.narrators.length} failed=${failed} - book details looked up`,
    );
    return { details, unanswered: failed && !found.description };
  }
}
