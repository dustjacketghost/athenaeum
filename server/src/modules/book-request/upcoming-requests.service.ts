import { Injectable } from '@nestjs/common';
import { BOOK_REQUEST_MEDIA_KINDS, Permission } from '@bookorbit/types';
import type { UpcomingReleaseWidgetItem, UpcomingReleasesWidgetData } from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import { UpcomingRequestsRepository, type UpcomingRequestRow } from './upcoming-requests.repository';

/** Books the widget lists. */
const WIDGET_LIMIT = 12;

/** The Tuesday on or after a YYYY-MM-DD day. */
export function comingTuesday(today: string): string {
  const day = new Date(`${today}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + ((2 - day.getUTCDay() + 7) % 7));
  return day.toISOString().slice(0, 10);
}

/** One item per book: both halves of an ebook and audiobook pair fold into one, led by the ebook. */
export function groupUpcomingRequests(rows: UpcomingRequestRow[]): UpcomingReleaseWidgetItem[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const taken = new Set<number>();
  const items: UpcomingReleaseWidgetItem[] = [];
  for (const row of rows) {
    if (taken.has(row.id)) continue;
    const companion = row.companionRequestId === null ? undefined : byId.get(row.companionRequestId);
    const paired = companion !== undefined && companion.companionRequestId === row.id && companion.mediaKind !== row.mediaKind;
    const halves = paired ? [row, companion] : [row];
    for (const half of halves) taken.add(half.id);
    const lead = halves.find((half) => half.mediaKind === 'ebook') ?? row;
    items.push({
      id: lead.id,
      title: lead.title,
      authors: lead.authors ?? [],
      seriesName: lead.seriesName,
      seriesIndex: lead.seriesIndex,
      coverUrl: halves.find((half) => half.coverUrl)?.coverUrl ?? null,
      formats: BOOK_REQUEST_MEDIA_KINDS.filter((kind) => halves.some((half) => half.mediaKind === kind)),
      available: halves.every((half) => half.status === 'available'),
    });
  }
  return items;
}

/** Fork: the dashboard's "Out Tuesday" widget, which follows the release dates of a reader's book requests. */
@Injectable()
export class UpcomingRequestsService {
  constructor(private readonly repo: UpcomingRequestsRepository) {}

  /** Requested books out on the coming Tuesday, today when it is Tuesday. Null for someone who cannot request books. */
  async outTuesday(user: RequestUser, today: string): Promise<UpcomingReleasesWidgetData | null> {
    if (!user.isSuperuser && !user.permissions.includes(Permission.BookRequestAccess)) return null;
    const date = comingTuesday(today);
    // Both formats of a book can be two rows, so ask for enough rows to fill the widget with books.
    const { rows, total } = await this.repo.findOutOn(user.id, date, WIDGET_LIMIT * 2);
    const listed = new Set(rows.map((row) => row.id));
    const missingHalves = [...new Set(rows.map((row) => row.companionRequestId).filter((id): id is number => id !== null && !listed.has(id)))];
    const halves = await this.repo.findOutOnByIds(user.id, date, missingHalves);
    return { date, total, items: groupUpcomingRequests([...rows, ...halves]).slice(0, WIDGET_LIMIT) };
  }
}
