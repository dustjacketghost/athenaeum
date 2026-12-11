const MAX_KEY_PART_LENGTH = 128;
const MAX_WAITING_PER_IP = 200;

export type AuthAttemptOutcome = 'failed' | 'succeeded' | 'unknown';

export interface AuthFailureLimits {
  windowMs: number;
  maxPairFailures: number;
  maxIpFailures: number;
  maxTrackedKeys: number;
}

interface FailureWindow {
  startedAt: number;
  failures: number;
}

/**
 * Counts failed sign-ins per `(clientIp, username)` pair and per client IP. Successful requests
 * never count, so a reader app that sends bursts of authenticated requests is not refused.
 *
 * An attempt holds a slot while its password is being checked, and no more slots are handed out
 * than there are failures left in the window. Attempts beyond that wait for a slot instead of
 * being checked alongside, so a burst of overlapping wrong guesses cannot get past the cap before
 * the first failure is counted.
 */
export class AuthFailureLimiter {
  private readonly pairWindows = new Map<string, FailureWindow>();
  private readonly ipWindows = new Map<string, FailureWindow>();
  private readonly pairInFlight = new Map<string, number>();
  private readonly ipInFlight = new Map<string, number>();
  private readonly ipWaiters = new Map<string, Array<() => void>>();

  constructor(private readonly limits: AuthFailureLimits) {}

  /**
   * Resolves to `null` once the attempt may go ahead, and the caller must then call `settle`.
   * Resolves to the seconds to wait when the attempt is refused; nothing is held in that case.
   */
  async acquire(address: string | null, username: string): Promise<number | null> {
    const ipKey = this.normalizeIp(address);
    const pairKey = this.buildPairKey(ipKey, username);
    for (;;) {
      const retryAfterSeconds = this.blockedRetryAfterSeconds(address, username);
      if (retryAfterSeconds !== null) return retryAfterSeconds;

      const now = Date.now();
      const pairRoom = this.limits.maxPairFailures - (this.currentWindow(this.pairWindows, pairKey, now)?.failures ?? 0);
      const ipRoom = this.limits.maxIpFailures - (this.currentWindow(this.ipWindows, ipKey, now)?.failures ?? 0);
      if ((this.pairInFlight.get(pairKey) ?? 0) < pairRoom && (this.ipInFlight.get(ipKey) ?? 0) < ipRoom) {
        this.pairInFlight.set(pairKey, (this.pairInFlight.get(pairKey) ?? 0) + 1);
        this.ipInFlight.set(ipKey, (this.ipInFlight.get(ipKey) ?? 0) + 1);
        return null;
      }

      const waiters = this.ipWaiters.get(ipKey) ?? [];
      if (waiters.length >= MAX_WAITING_PER_IP) return 1;
      this.ipWaiters.set(ipKey, waiters);
      await new Promise<void>((resolve) => waiters.push(resolve));
    }
  }

  settle(address: string | null, username: string, outcome: AuthAttemptOutcome): void {
    const ipKey = this.normalizeIp(address);
    const pairKey = this.buildPairKey(ipKey, username);
    this.release(this.pairInFlight, pairKey);
    this.release(this.ipInFlight, ipKey);
    if (outcome === 'failed') this.recordFailure(address, username);
    if (outcome === 'succeeded') this.clearSuccess(address, username);

    const waiters = this.ipWaiters.get(ipKey);
    if (!waiters) return;
    this.ipWaiters.delete(ipKey);
    for (const wake of waiters) wake();
  }

  private release(map: Map<string, number>, key: string): void {
    const held = (map.get(key) ?? 0) - 1;
    if (held > 0) map.set(key, held);
    else map.delete(key);
  }

  private blockedRetryAfterSeconds(address: string | null, username: string): number | null {
    const now = Date.now();
    const ipKey = this.normalizeIp(address);
    const pairWindow = this.currentWindow(this.pairWindows, this.buildPairKey(ipKey, username), now);
    const ipWindow = this.currentWindow(this.ipWindows, ipKey, now);

    const pairRetry = pairWindow && pairWindow.failures >= this.limits.maxPairFailures ? this.retryAfterSeconds(pairWindow, now) : null;
    const ipRetry = ipWindow && ipWindow.failures >= this.limits.maxIpFailures ? this.retryAfterSeconds(ipWindow, now) : null;

    if (pairRetry === null && ipRetry === null) return null;
    return Math.max(pairRetry ?? 0, ipRetry ?? 0);
  }

  private recordFailure(address: string | null, username: string): void {
    const now = Date.now();
    const ipKey = this.normalizeIp(address);
    this.incrementWindow(this.pairWindows, this.buildPairKey(ipKey, username), now);
    this.incrementWindow(this.ipWindows, ipKey, now);
  }

  private clearSuccess(address: string | null, username: string): void {
    // Only the pair bucket, so one valid sign-in cannot reset the per-IP cap.
    this.pairWindows.delete(this.buildPairKey(this.normalizeIp(address), username));
  }

  private normalizeIp(address: string | null): string {
    const trimmed = address?.trim();
    return trimmed ? trimmed.slice(0, MAX_KEY_PART_LENGTH) : 'unknown';
  }

  private buildPairKey(ipKey: string, username: string): string {
    return `${ipKey}\0${username.trim().toLowerCase().slice(0, MAX_KEY_PART_LENGTH)}`;
  }

  private currentWindow(map: Map<string, FailureWindow>, key: string, now: number): FailureWindow | null {
    const window = map.get(key);
    if (!window) return null;
    if (now - window.startedAt >= this.limits.windowMs) {
      map.delete(key);
      return null;
    }
    return window;
  }

  private incrementWindow(map: Map<string, FailureWindow>, key: string, now: number): void {
    const existing = this.currentWindow(map, key, now);
    if (existing) {
      existing.failures += 1;
      return;
    }
    // Insertion order matches ascending startedAt, so the head is always expired or oldest.
    if (map.size >= this.limits.maxTrackedKeys) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
    map.set(key, { startedAt: now, failures: 1 });
  }

  private retryAfterSeconds(window: FailureWindow, now: number): number {
    return Math.max(1, Math.ceil((window.startedAt + this.limits.windowMs - now) / 1000));
  }
}
