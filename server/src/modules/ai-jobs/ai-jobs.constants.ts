export const AI_JOBS_LEASE_MS = 2 * 60_000;
export const AI_JOBS_RENEW_MS = 30_000;
export const AI_JOBS_DISPATCH_INTERVAL_MS = 2_000;
export const AI_JOBS_RECOVERY_INTERVAL_MS = 30_000;
export const AI_JOBS_HOUSEKEEPING_INTERVAL_MS = 60_000;
export const AI_JOBS_SWEEP_INTERVAL_MS = 6 * 60 * 60_000;

/** A job that keeps losing its lease (it takes its server down, say) fails instead of looping. */
export const AI_JOBS_MAX_ATTEMPTS = 5;

/** Units of one parallel step in flight at once. The connection's limiter bounds actual requests. */
export const AI_JOBS_UNIT_CONCURRENCY = 12;

/** How often a running job re-reads its own row and its allowed hours before a request, to notice a cancel or a change. */
export const AI_JOBS_STATE_CHECK_MS = 1_000;

/** Below this share of finished units, a step fails the job with `low-coverage`. */
export const AI_JOBS_MIN_COVERAGE = 0.9;

/**
 * Fork: a run fails `cut-short` once this many replies were cut short even with twice the room. Each
 * one is billed at the full output allowance, and the split that follows sends more of them, so a
 * model that rambles on every passage would otherwise spend many times the estimate.
 */
export const AI_JOBS_CUT_SHORT_LIMIT = 8;

/**
 * Fork: once a slot's model has failed this many times in one run and a backup answered instead,
 * the run tries it last, so a build does not pay for the same failure on every unit.
 */
export const AI_JOBS_FALLBACK_DEMOTE_AFTER = 3;

/** A unit whose reply is still cut short at this many characters of input is left out as `too-long`. */
export const AI_JOBS_SPLIT_FLOOR_CHARS = 1_000;

/** A build pauses `over-estimate` once it has spent this many times its estimate, unless its feature sets its own factor. */
export const AI_JOBS_OVER_ESTIMATE_FACTOR = 3;

/** A job paused `provider-down` this long fails. */
export const AI_JOBS_PROVIDER_DOWN_GIVE_UP_MS = 24 * 60 * 60_000;

/**
 * A job whose runs end `provider-down` from its own requests this many times in a row, none of them
 * finishing a unit of a model step, fails: the provider passes its connection test but cannot do this
 * job's work.
 */
export const AI_JOBS_PROVIDER_DOWN_GIVE_UP_RUNS = 3;

/**
 * A job waiting on a used-up quota fails once the quota has stayed used up this long: long enough
 * for a monthly allowance when the provider said when it resets, and for a weekly one when it did not.
 */
export const AI_JOBS_QUOTA_GIVE_UP_MS = 35 * 24 * 60 * 60_000;
export const AI_JOBS_QUOTA_UNKNOWN_GIVE_UP_MS = 8 * 24 * 60 * 60_000;

/** Failed jobs leave status after this long. */
export const AI_JOBS_FAILED_VISIBLE_MS = 30 * 24 * 60 * 60_000;

/** Cached units no current artifact or unfinished job uses are removed after this long unused. */
export const AI_JOBS_STEP_CACHE_TTL_MS = 30 * 24 * 60 * 60_000;

export const AI_JOBS_EVENTS_PER_JOB = 300;
export const AI_JOBS_EVENTS_PAGE = 500;
