import { mapBookRequestRow } from './book-request.mapper';
import type { BookRequestJoinedRow } from './book-request.repository';

function row(request: Record<string, unknown>): BookRequestJoinedRow {
  return {
    request: { id: 1, userId: 2, mediaKind: 'ebook', title: 'A Book', createdAt: new Date(), updatedAt: new Date(), ...request },
    requesterUsername: 'hads',
    requesterName: 'Hads',
    decidedByUsername: null,
    decidedByName: null,
    targetLibraryName: null,
  } as unknown as BookRequestJoinedRow;
}

describe('mapBookRequestRow tracking status', () => {
  it('keeps a status set by hand while the request is still open', () => {
    const item = mapBookRequestRow(
      row({ status: 'approved', trackingStatus: 'grabbed', trackingStatusSource: 'manual', publishedDate: '2026-11-01' }),
      [],
      null,
      false,
      false,
      '2026-12-01',
    );
    expect(item).toMatchObject({ trackingStatus: 'grabbed', trackingStatusAuto: false });
  });

  it('shows no tracking status once the request is available, whatever was set by hand', () => {
    const item = mapBookRequestRow(
      row({ status: 'available', trackingStatus: 'grabbed', trackingStatusSource: 'manual', publishedDate: '2026-11-01' }),
      [],
      null,
      false,
      false,
      '2026-12-01',
    );
    expect(item).toMatchObject({ trackingStatus: null, trackingStatusAuto: true });
  });

  it('treats an older row with a stored status the same way once it is available', () => {
    const item = mapBookRequestRow(
      row({ status: 'available', trackingStatus: 'missing', trackingStatusSource: null }),
      [],
      null,
      false,
      false,
      '2026-12-01',
    );
    expect(item).toMatchObject({ trackingStatus: null, trackingStatusAuto: true });
  });
});
