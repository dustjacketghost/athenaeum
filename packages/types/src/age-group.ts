/** Fork: who a book is written for (Middle Grade, Young Adult, ...). A book has at most one. */

export interface AgeGroup {
  id: number;
  name: string;
  /** Shown when hovering the badge, such as "Ages 12 to 18". */
  ages: string | null;
  /** An Iconify id such as `solar:backpack-linear`, from the website's bundled set. */
  icon: string | null;
  /** The list's order, youngest first. Also picks the badge's colour slot. */
  position: number;
  /** How many books have this age group. Sent only to people who manage the list. */
  bookCount?: number;
}

export interface CreateAgeGroupRequest {
  name: string;
  ages?: string | null;
  icon?: string | null;
}

export interface UpdateAgeGroupRequest {
  name?: string;
  ages?: string | null;
  icon?: string | null;
}

export interface ReorderAgeGroupsRequest {
  /** Every age group's id, in the new order. */
  ids: number[];
}

export interface SetBookAgeGroupRequest {
  /** Null clears it. */
  ageGroupId: number | null;
}

export interface BulkSetAgeGroupResult {
  changed: number;
}

/** Which age groups one person may see. Books outside them are hidden from that person everywhere. */
export interface UserAgeGroupLimit {
  hiddenAgeGroupIds: number[];
  /** Also hide books that have no age group yet. */
  hideUnassigned: boolean;
  /** Superusers always see every book, so the limit does not apply to them. */
  exempt: boolean;
}

export interface UpdateUserAgeGroupLimitRequest {
  hiddenAgeGroupIds: number[];
  hideUnassigned: boolean;
}

/** One age group's part of moving genres named like age groups into the age group field. */
export interface AgeGroupFromGenresGroup {
  ageGroupId: number;
  name: string;
  /** Books with a genre of this name that would get this age group. */
  books: number;
}

export interface AgeGroupFromGenresPreview {
  groups: AgeGroupFromGenresGroup[];
  /** Books with genres naming two or more age groups. They are left for a person to pick. */
  conflicts: number;
  /** Books that already have a different age group. They keep it. */
  alreadySet: number;
  /** Books whose age group genres would be taken off, including books that already have the matching age group. */
  genreCleanup: number;
  /** Age group genres that stay on books because a person's genre restrictions use them. */
  keptGenres: string[];
}

export interface AgeGroupFromGenresRequest {
  /** Also take the age group genre off each book that was moved. */
  removeGenres: boolean;
}

export interface AgeGroupFromGenresResult {
  assigned: number;
  genresRemoved: number;
  conflicts: number;
  alreadySet: number;
}
