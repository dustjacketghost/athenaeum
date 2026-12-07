import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { ListMixedSeriesDto, ListWaitingBooksDto } from './list-series-review.dto';

async function errorsFor<T extends object>(cls: new () => T, query: Record<string, string>): Promise<string[]> {
  const errors = await validate(plainToInstance(cls, query));
  return errors.map((error) => error.property);
}

describe('series review list queries', () => {
  it('reads page and size from the query string as numbers', () => {
    expect(plainToInstance(ListMixedSeriesDto, { view: 'fine', page: '2', size: '25' })).toMatchObject({ view: 'fine', page: 2, size: 25 });
    expect(plainToInstance(ListWaitingBooksDto, { page: '0', size: '100' })).toMatchObject({ page: 0, size: 100 });
  });

  it('refuses a negative page, a page size over 100 and an unknown view', async () => {
    await expect(errorsFor(ListMixedSeriesDto, { view: 'all', page: '-1', size: '101' })).resolves.toEqual(['view', 'page', 'size']);
    await expect(errorsFor(ListWaitingBooksDto, { page: '-1', size: '0' })).resolves.toEqual(['page', 'size']);
    await expect(errorsFor(ListWaitingBooksDto, {})).resolves.toEqual([]);
  });
});
