import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { sanitizeLogValue } from '../../../common/utils/log-sanitize.utils';
import { publishedYearFromDateKey } from '../../../common/utils/published-date.utils';
import { AppSettingsService } from '../../app-settings/app-settings.service';
import { BookRequestGateway } from '../book-request.gateway';
import { BookRequestRepository } from '../book-request.repository';
import { ReleaseDateSiteLookup, type DatedKind, type RequestForDate, type SiteAnswer } from './release-date-site-lookup.service';

const AUDIOBOOK_BACKFILL_KEY = 'book_request_audiobook_dates_backfilled_v1';
const EBOOK_BACKFILL_KEY = 'book_request_ebook_dates_backfilled_v1';
/** Spacing between catch-up lookups, so a long backlog does not hammer any one site. */
const BACKFILL_DELAY_MS = 3_000;
const RECHECK_LAST_RUN_KEY = 'book_request_weekly_recheck_last_run';
/** The last request a capped run reached, so the next run carries on from there instead of starting over. */
const RECHECK_CURSOR_KEY = 'book_request_weekly_recheck_cursor';
const RECHECK_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
/** Wider spacing than the one-time catch-up: these runs come round again, so they stay a light, steady trickle. */
const RECHECK_DELAY_MS = 5_000;
/** A ceiling on one week's run, so even a huge backlog finishes in a couple of hours. */
const RECHECK_MAX_REQUESTS = 1_000;
/** A lookup that could not ask every site is tried again after a day. */
const RETRY_AFTER_MS = 24 * 60 * 60 * 1000;
/** Per hourly run, so a large backlog spreads over the day. */
const RETRY_MAX_REQUESTS = 40;

interface LookUpOptions {
  /** Look an ebook with a date up again too, fill a missing cover, and ask the sites live. */
  recheck?: boolean;
  /** Ask every site at once, for someone waiting on the answer who wants to see what each said. */
  everySite?: boolean;
}

interface EnrichOutcome {
  /** False when the request is not one that gets a lookup. */
  checked: boolean;
  found: boolean;
  dateChanged: boolean;
  coverAdded: boolean;
}

/**
 * Fills in the release date a request shows. An audiobook comes out on its own date, often weeks
 * after the print edition, while the request form takes its date from whichever result was picked,
 * usually an ebook one: so an audiobook is always looked up. An ebook's picked date is normally
 * right, but a request made from an existing book's page carries none, so an ebook without a full
 * date is looked up. The date of the first site whose title and author both match is kept; nothing
 * changes without a confident match.
 *
 * Every lookup records what each site said, so a request can tell "no ebook exists" apart from "a
 * site could not be asked". The second kind is tried again daily while there is no date.
 *
 * Once a week every open request is checked again, since release dates move and pre-release books
 * gain their cover art late: dates are updated and a request with no cover gets the matched result's.
 * That run is spaced out, skips any site that has asked BookOrbit to slow down, and is capped.
 */
@Injectable()
export class RequestReleaseDateService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RequestReleaseDateService.name);

  constructor(
    private readonly repo: BookRequestRepository,
    private readonly sites: ReleaseDateSiteLookup,
    private readonly gateway: BookRequestGateway,
    private readonly appSettings: AppSettingsService,
  ) {}

  private busy = false;
  private readonly checksInFlight = new Map<number, Promise<EnrichOutcome>>();

  onApplicationBootstrap(): void {
    void this.backfillAll();
  }

  /** Checked hourly; the re-check itself runs once seven days have passed since the last one began. */
  @Cron('0 23 * * * *')
  async runWeeklyRecheck(now: Date = new Date()): Promise<void> {
    if (this.busy) return;
    const lastRun = Date.parse((await this.appSettings.getValue(RECHECK_LAST_RUN_KEY)) ?? '');
    if (Number.isFinite(lastRun) && now.getTime() - lastRun < RECHECK_INTERVAL_MS) return;
    this.busy = true;
    try {
      // Marked before the run, so restarts during a long run never set off a second one that week.
      await this.appSettings.setValue(RECHECK_LAST_RUN_KEY, now.toISOString());
      await this.recheckAll();
    } finally {
      this.busy = false;
    }
  }

  /** Requests still without a date that were never looked up, or whose last lookup could not ask every site. */
  @Cron('0 43 * * * *')
  async retryUnchecked(now: Date = new Date()): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const ids = await this.repo.findUncheckedReleaseIds(new Date(now.getTime() - RETRY_AFTER_MS), RETRY_MAX_REQUESTS);
      if (ids.length === 0) return;
      const startedAt = Date.now();
      this.logger.log(`[book_request.release_retry] [start] requests=${ids.length} - looking up missing release dates again`);
      let found = 0;
      for (const [index, id] of ids.entries()) {
        if (index > 0) await new Promise((resolve) => setTimeout(resolve, RECHECK_DELAY_MS));
        try {
          const outcome = await this.lookUp(id, { recheck: true });
          if (outcome.found) found++;
          // Otherwise a request that cannot be looked up would head every batch.
          if (!outcome.checked) await this.repo.recordReleaseCheck(id, new Date(), true, []);
        } catch (error: unknown) {
          this.logFailure(id, error);
        }
      }
      this.logger.log(
        `[book_request.release_retry] [end] requests=${ids.length} durationMs=${Date.now() - startedAt} found=${found} - missing release dates looked up again`,
      );
    } finally {
      this.busy = false;
    }
  }

  /** Someone asked for this one now. A second press while it runs shares the same lookup. */
  async checkNow(requestId: number): Promise<void> {
    let check = this.checksInFlight.get(requestId);
    if (!check) {
      check = this.lookUp(requestId, { recheck: true, everySite: true }).finally(() => this.checksInFlight.delete(requestId));
      this.checksInFlight.set(requestId, check);
    }
    await check;
  }

  private async recheckAll(): Promise<void> {
    const ids = await this.nextRecheckBatch();
    const startedAt = Date.now();
    this.logger.log(`[book_request.weekly_recheck] [start] requests=${ids.length} - re-checking release dates and covers`);
    let found = 0;
    let datesChanged = 0;
    let coversAdded = 0;
    for (const [index, id] of ids.entries()) {
      if (index > 0) await new Promise((resolve) => setTimeout(resolve, RECHECK_DELAY_MS));
      try {
        const outcome = await this.lookUp(id, { recheck: true });
        if (outcome.found) found++;
        if (outcome.dateChanged) datesChanged++;
        if (outcome.coverAdded) coversAdded++;
      } catch (error: unknown) {
        this.logFailure(id, error);
      }
    }
    this.logger.log(
      `[book_request.weekly_recheck] [end] requests=${ids.length} durationMs=${Date.now() - startedAt} found=${found} datesChanged=${datesChanged} coversAdded=${coversAdded} - release dates and covers re-checked`,
    );
  }

  /**
   * Up to one run's worth of open requests. A backlog larger than that is worked through over
   * successive weeks: a run that hits the cap remembers where it stopped, and the run that reaches
   * the end starts again from the oldest.
   */
  private async nextRecheckBatch(): Promise<number[]> {
    const cursor = Number((await this.appSettings.getValue(RECHECK_CURSOR_KEY)) ?? '');
    let ids = await this.repo.findOpenDatedIds(RECHECK_MAX_REQUESTS, Number.isInteger(cursor) && cursor > 0 ? cursor : 0);
    if (ids.length === 0 && cursor > 0) ids = await this.repo.findOpenDatedIds(RECHECK_MAX_REQUESTS, 0);
    const reachedCap = ids.length === RECHECK_MAX_REQUESTS;
    await this.appSettings.setValue(RECHECK_CURSOR_KEY, reachedCap ? String(ids[ids.length - 1]) : '');
    return ids;
  }

  /** Fire and forget: a request is never held up by a search on another site. */
  enrichInBackground(requestId: number): void {
    void this.enrich(requestId).catch((error: unknown) => this.logFailure(requestId, error));
  }

  async enrich(requestId: number): Promise<boolean> {
    return (await this.lookUp(requestId, {})).found;
  }

  private async lookUp(requestId: number, options: LookUpOptions): Promise<EnrichOutcome> {
    const none: EnrichOutcome = { checked: false, found: false, dateChanged: false, coverAdded: false };
    const recheck = options.recheck === true;
    const joined = await this.repo.findById(requestId);
    if (!joined) return none;
    const request = joined.request as RequestForDate;
    if (!request.title.trim()) return none;
    const kind = datedKind(request, recheck);
    if (!kind) return none;

    const startedAt = Date.now();
    const wantCover = recheck && !request.coverUrl;
    const answers = await this.askSites(kind, request, wantCover, options);
    const dated = answers.find((answer) => answer.site.result === 'found');
    const date = dated?.site.date ?? null;
    const cover = wantCover ? (answers.find((answer) => answer.cover)?.cover ?? null) : null;

    const differs = date !== null && date !== request.publishedDate;
    const kept = differs && recheck && isSettledDate(request.publishedDate, date, new Date());
    const dateChanged = differs && !kept;
    if (dateChanged) await this.repo.setPublishedDate(request.id, date, publishedYearFromDateKey(date));
    const coverAdded = cover !== null && (await this.repo.setCoverUrlIfMissing(request.id, cover));

    // With no site to ask, nothing was learned either, so it counts as not having been checked.
    const failed = date === null && (answers.length === 0 || answers.some((answer) => answer.site.result === 'failed'));
    await this.repo.recordReleaseCheck(
      request.id,
      new Date(),
      failed,
      answers.map((answer) => answer.site),
    );
    const labelChanged = !request.publishedDate && failed !== (request.releaseCheckFailed === true);
    if (dateChanged || coverAdded || labelChanged) this.gateway.emitChanged();

    const outcome = dateChanged
      ? 'release date changed'
      : kept
        ? 'a different date was found but the released date was kept'
        : date
          ? 'release date confirmed'
          : failed
            ? 'no release date, and not every site could be asked'
            : 'no site lists a release date';
    this.logger.log(
      `[book_request.release_date] [end] requestId=${request.id} mediaKind=${kind} provider=${dated?.site.provider ?? 'none'} recheck=${recheck} durationMs=${Date.now() - startedAt} changed=${dateChanged} from=${request.publishedDate ?? 'none'} to=${dateChanged ? date : (request.publishedDate ?? 'none')} found=${date ?? 'none'} coverAdded=${coverAdded} sites=${answers.map((answer) => `${answer.site.provider}:${answer.site.result}`).join(',') || 'none'} - ${outcome}`,
    );
    return { checked: true, found: date !== null, dateChanged, coverAdded };
  }

  /** One site at a time, stopping once there is nothing left to learn, unless every answer is wanted. */
  private async askSites(kind: DatedKind, request: RequestForDate, wantCover: boolean, options: LookUpOptions): Promise<SiteAnswer[]> {
    const sites = await this.sites.sitesFor(kind);
    const live = options.recheck === true;
    if (options.everySite) return Promise.all(sites.map((site) => this.sites.ask(site, kind, request, live)));

    const answers: SiteAnswer[] = [];
    for (const site of sites) {
      answers.push(await this.sites.ask(site, kind, request, live));
      const hasDate = answers.some((answer) => answer.site.result === 'found');
      if (hasDate && (!wantCover || answers.some((answer) => answer.cover))) break;
    }
    return answers;
  }

  private async backfillAll(): Promise<void> {
    this.busy = true;
    try {
      await this.backfillOnce('audiobook', AUDIOBOOK_BACKFILL_KEY, () => this.repo.findOpenAudiobookIds());
      await this.backfillOnce('ebook', EBOOK_BACKFILL_KEY, () => this.repo.findOpenEbookIdsWithoutDate());
    } finally {
      this.busy = false;
    }
  }

  /** Brings existing open requests of one format up to date once, slowly, then never again. */
  private async backfillOnce(kind: DatedKind, key: string, findIds: () => Promise<number[]>): Promise<void> {
    if ((await this.appSettings.getValue(key)) === 'true') return;
    const ids = await findIds();
    const startedAt = Date.now();
    this.logger.log(`[book_request.release_date_backfill] [start] mediaKind=${kind} requests=${ids.length} - looking up release dates`);
    let found = 0;
    for (const [index, id] of ids.entries()) {
      if (index > 0) await new Promise((resolve) => setTimeout(resolve, BACKFILL_DELAY_MS));
      try {
        if (await this.enrich(id)) found++;
      } catch (error: unknown) {
        this.logFailure(id, error);
      }
    }
    await this.appSettings.setValue(key, 'true');
    this.logger.log(
      `[book_request.release_date_backfill] [end] mediaKind=${kind} requests=${ids.length} found=${found} durationMs=${Date.now() - startedAt} - release dates caught up`,
    );
  }

  private logFailure(requestId: number, error: unknown): void {
    this.logger.warn(
      `[book_request.release_date] [fail] requestId=${requestId} errorClass=${error instanceof Error ? error.constructor.name : 'UnknownError'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - release date lookup failed`,
    );
  }
}

/**
 * Which lookup a request gets, if any: every audiobook, and an ebook only when it has no full date,
 * except in the weekly re-check, where an ebook's date is checked again too.
 */
function datedKind(request: RequestForDate, recheck: boolean): DatedKind | null {
  if (request.mediaKind === 'audiobook') return 'audiobook';
  if (request.mediaKind === 'ebook' && (recheck || !request.publishedDate)) return 'ebook';
  return null;
}

/**
 * A book that is already out does not get a new release date: when the date on file and the one
 * just found are both in the past, the difference is another edition's date, not news. A date still
 * ahead, on either side, is a release that moved and is taken.
 */
export function isSettledDate(current: string | null, found: string, now: Date): boolean {
  if (!current) return false;
  const today = now.toISOString().slice(0, 10);
  return current <= today && found <= today;
}
