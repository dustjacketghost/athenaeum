import { Permission } from '@bookorbit/types';

import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { NewReleasesAdminController, NewReleasesController } from './new-releases.controller';
import type { NewReleasesService } from './new-releases.service';
import type { ReleaseDetailsService } from './release-details.service';
import type { SeriesBooksService } from './series-books.service';

const user = { id: 7 } as RequestUser;

function makeController() {
  const service = {
    overview: vi.fn().mockResolvedValue('overview'),
    updateUserSettings: vi.fn().mockResolvedValue('settings'),
    requestRelease: vi.fn().mockResolvedValue('requested'),
    listFollows: vi.fn().mockResolvedValue('follows'),
    findFollow: vi.fn().mockResolvedValue({ id: 3 }),
    follow: vi.fn().mockResolvedValue('followed'),
    followAll: vi.fn().mockResolvedValue('followed all'),
    setAutoRequest: vi.fn().mockResolvedValue('auto-request saved'),
    unfollow: vi.fn().mockResolvedValue(undefined),
    setState: vi.fn().mockResolvedValue(undefined),
    serverSettings: vi.fn().mockResolvedValue('server'),
    updateServerSettings: vi.fn().mockResolvedValue('server updated'),
  };
  const seriesBooks = {
    list: vi.fn().mockResolvedValue('books'),
    request: vi.fn().mockResolvedValue('series requested'),
  };
  const releaseDetails = { get: vi.fn().mockResolvedValue('details') };
  return {
    service,
    seriesBooks,
    releaseDetails,
    controller: new NewReleasesController(
      service as unknown as NewReleasesService,
      seriesBooks as unknown as SeriesBooksService,
      releaseDetails as unknown as ReleaseDetailsService,
    ),
    admin: new NewReleasesAdminController(service as unknown as NewReleasesService),
  };
}

describe('NewReleasesController', () => {
  it('requires New Releases access, plus request access for anything that files a request', () => {
    expect(Reflect.getMetadata(PERMISSION_KEY, NewReleasesController)).toBe(Permission.NewReleasesAccess);
    for (const method of ['requestRelease', 'requestSeriesBooks'] as const) {
      expect(Reflect.getMetadata(PERMISSION_KEY, NewReleasesController.prototype[method])).toEqual([
        Permission.NewReleasesAccess,
        Permission.BookRequestAccess,
      ]);
    }
    expect(Reflect.getMetadata(PERMISSION_KEY, NewReleasesAdminController)).toBe(Permission.ManageBookRequests);
  });

  it('reads the hidden flag from the query string', async () => {
    const { controller, service } = makeController();
    await expect(controller.overview(user, { hidden: 'true' })).resolves.toBe('overview');
    await controller.overview(user, {});
    expect(service.overview).toHaveBeenNthCalledWith(1, user, { includeHidden: true });
    expect(service.overview).toHaveBeenNthCalledWith(2, user, { includeHidden: false });
  });

  it('passes each request on to the service for the current user', async () => {
    const { controller, service, seriesBooks } = makeController();
    const settingsDto = {} as never;
    await expect(controller.updateSettings(user, settingsDto)).resolves.toBe('settings');
    expect(service.updateUserSettings).toHaveBeenCalledWith(user, settingsDto);

    const seriesQuery = { name: 'Dune', author: 'Frank Herbert', hardcoverIds: ['dune'] };
    await expect(controller.listSeriesBooks(user, seriesQuery)).resolves.toBe('books');
    expect(seriesBooks.list).toHaveBeenCalledWith(user, seriesQuery);

    const seriesRequest = { ...seriesQuery, keys: ['a'] };
    await expect(controller.requestSeriesBooks(user, seriesRequest)).resolves.toBe('series requested');
    expect(seriesBooks.request).toHaveBeenCalledWith(user, seriesRequest, ['a']);

    await expect(controller.requestRelease(user, 4, { formats: ['ebook'] } as never)).resolves.toBe('requested');
    expect(service.requestRelease).toHaveBeenCalledWith(user, 4, ['ebook']);

    const listQuery = {} as never;
    await expect(controller.listFollows(user, listQuery)).resolves.toBe('follows');
    expect(service.listFollows).toHaveBeenCalledWith(user, listQuery);

    await expect(controller.findFollow(user, { kind: 'series', name: 'Dune' } as never)).resolves.toEqual({ follow: { id: 3 } });
    expect(service.findFollow).toHaveBeenCalledWith(user, 'series', 'Dune');

    const followDto = { kind: 'author', name: 'Ursula K. Le Guin' } as never;
    await expect(controller.follow(user, followDto)).resolves.toBe('followed');
    expect(service.follow).toHaveBeenCalledWith(user, followDto);

    await expect(controller.updateFollow(user, 9, { autoRequest: true })).resolves.toBe('auto-request saved');
    expect(service.setAutoRequest).toHaveBeenCalledWith(user, 9, true);

    await controller.unfollow(user, 9);
    expect(service.unfollow).toHaveBeenCalledWith(user, 9);

    await controller.setState(user, 5, { state: 'hidden' } as never);
    expect(service.setState).toHaveBeenCalledWith(user, 5, 'hidden');
  });

  it('answers a card with the kept book details', async () => {
    const { controller, releaseDetails } = makeController();
    await expect(controller.details(8)).resolves.toBe('details');
    expect(releaseDetails.get).toHaveBeenCalledWith(8);
  });

  it('includes unfollowed names in Follow all only when asked', async () => {
    const { controller, service } = makeController();
    await expect(controller.followAll(user, { kind: 'series', includeUnfollowed: true } as never)).resolves.toBe('followed all');
    await controller.followAll(user, { kind: 'author' } as never);
    expect(service.followAll).toHaveBeenNthCalledWith(1, user, 'series', true);
    expect(service.followAll).toHaveBeenNthCalledWith(2, user, 'author', false);
  });
});

describe('NewReleasesAdminController', () => {
  it('reads and saves the server-wide defaults', async () => {
    const { admin, service } = makeController();
    await expect(admin.get()).resolves.toBe('server');
    const dto = {} as never;
    await expect(admin.update(dto)).resolves.toBe('server updated');
    expect(service.updateServerSettings).toHaveBeenCalledWith(dto);
  });
});
