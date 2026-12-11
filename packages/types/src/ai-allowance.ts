/** Fork: what one person may spend on AI each month, and what they have spent. */
export interface UserAiAllowance {
  /** `YYYY-MM` in the server's time zone. */
  month: string;
  /** Dollars a month; null only for superusers, who have no limit. With nothing saved it is 0. */
  monthlyLimit: number | null;
  spentMicros: number;
  /** Superusers are never limited, whatever is saved. */
  exempt: boolean;
  usedUp: boolean;
}

export interface UpdateUserAiAllowanceRequest {
  /** Dollars a month; null clears the saved limit, which puts the person back at $0. */
  monthlyLimit: number | null;
}

/** The `errorCode` of a request refused because the person's allowance is used up. */
export const AI_ALLOWANCE_USED_UP = "AI_ALLOWANCE_USED_UP";

/** The highest monthly limit the form accepts, in dollars. */
export const AI_ALLOWANCE_MAX_DOLLARS = 10_000;
