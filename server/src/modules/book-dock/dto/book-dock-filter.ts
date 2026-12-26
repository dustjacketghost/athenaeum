import { applyDecorators } from '@nestjs/common';
import { IsIn, IsOptional, IsString, Matches, ValidateIf } from 'class-validator';
import { BOOK_DOCK_HOLD_FILTERS, BOOK_DOCK_UNSORTED_FILTER, type BookDockHoldFilter } from '@bookorbit/types';

import type { BookDockFilter } from '../book-dock.repository';

/** Nine digits keeps any id inside a Postgres integer. */
const DOCK_FILTER_PATTERN = /^(unsorted|[1-9]\d{0,8})$/;

/** The page's dock switcher: `unsorted`, or one library dock's id as a string. */
export function IsBookDockFilter(): PropertyDecorator {
  return applyDecorators(IsOptional(), IsString(), Matches(DOCK_FILTER_PATTERN));
}

/** The page's hold chips: `held`, `clear`, or one hold reason. */
export function IsBookDockHoldFilter(): PropertyDecorator {
  return applyDecorators(IsOptional(), IsIn(BOOK_DOCK_HOLD_FILTERS));
}

/** Fork: one or more file types as the page's format counts name them, such as `epub,m4b`. */
const FORMATS_FILTER_PATTERN = /^[a-z0-9]{1,20}(,[a-z0-9]{1,20}){0,29}$/;

export function IsBookDockFormatsFilter(): PropertyDecorator {
  return applyDecorators(
    ValidateIf((_, value) => value !== undefined),
    IsString(),
    Matches(FORMATS_FILTER_PATTERN),
  );
}

export function toBookDockFilter(value: { dock?: string; hold?: string; formats?: string }): BookDockFilter | undefined {
  const { dock, hold, formats } = value;
  if (dock === undefined && hold === undefined && formats === undefined) return undefined;
  return {
    ...(dock === undefined ? {} : { dock: dock === BOOK_DOCK_UNSORTED_FILTER ? ('unsorted' as const) : Number(dock) }),
    ...(hold === undefined ? {} : { hold: hold as BookDockHoldFilter }),
    ...(formats === undefined ? {} : { formats: formats.split(',') }),
  };
}
