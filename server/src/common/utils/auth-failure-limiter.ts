const MAX_KEY_PART_LENGTH = 128;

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
 * never count, so a reader app that sends bursts of authenticated requests is not slowed down.
 */
export class AuthFailureLimiter {
  private readonly pairWindows = new Map<string, FailureWindow>();
  private readonly ipWindows = new Map<string, FailureWindow>();

  constructor(private readonly limits: AuthFailureLimits) {}

  blockedRetryAfterSeconds(address: string | null, username: string): number | null {
    const now = Date.now();
    const ipKey = this.normalizeIp(address);
    const pairWindow = this.currentWindow(this.pairWindows, this.buildPairKey(ipKey, username), now);
    const ipWindow = this.currentWindow(this.ipWindows, ipKey, now);

    const pairRetry = pairWindow && pairWindow.failures >= this.limits.maxPairFailures ? this.retryAfterSeconds(pairWindow, now) : null;
    const ipRetry = ipWindow && ipWindow.failures >= this.limits.maxIpFailures ? this.retryAfterSeconds(ipWindow, now) : null;

    if (pairRetry === null && ipRetry === null) return null;
    return Math.max(pairRetry ?? 0, ipRetry ?? 0);
  }

  recordFailure(address: string | null, username: string): void {
    const now = Date.now();
    const ipKey = this.normalizeIp(address);
    this.incrementWindow(this.pairWindows, this.buildPairKey(ipKey, username), now);
    this.incrementWindow(this.ipWindows, ipKey, now);
  }

  clearSuccess(address: string | null, username: string): void {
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
