import { AuthFailureLimiter } from './auth-failure-limiter';

const LIMITS = { windowMs: 60_000, maxPairFailures: 3, maxIpFailures: 5, maxTrackedKeys: 100 };

describe('AuthFailureLimiter', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('refuses a name and address after the allowed failures, then lets it try again once the window passes', async () => {
    vi.useFakeTimers();
    const limiter = new AuthFailureLimiter(LIMITS);
    for (let attempt = 0; attempt < LIMITS.maxPairFailures; attempt++) {
      await expect(limiter.acquire('203.0.113.5', 'reader')).resolves.toBeNull();
      limiter.settle('203.0.113.5', 'reader', 'failed');
    }

    await expect(limiter.acquire('203.0.113.5', 'READER ')).resolves.toBe(60);
    await expect(limiter.acquire('198.51.100.7', 'reader')).resolves.toBeNull();

    vi.advanceTimersByTime(LIMITS.windowMs);
    await expect(limiter.acquire('203.0.113.5', 'reader')).resolves.toBeNull();
  });

  it('caps failures per address across different names', async () => {
    const limiter = new AuthFailureLimiter(LIMITS);
    for (let attempt = 0; attempt < LIMITS.maxIpFailures; attempt++) {
      await expect(limiter.acquire('203.0.113.5', `name${attempt}`)).resolves.toBeNull();
      limiter.settle('203.0.113.5', `name${attempt}`, 'failed');
    }

    await expect(limiter.acquire('203.0.113.5', 'someone-else')).resolves.toEqual(expect.any(Number));
  });

  it('holds back attempts beyond the failures left until one in flight settles', async () => {
    const limiter = new AuthFailureLimiter(LIMITS);
    for (let attempt = 0; attempt < LIMITS.maxPairFailures; attempt++) {
      await expect(limiter.acquire('203.0.113.5', 'reader')).resolves.toBeNull();
    }
    let waiting: number | null | 'pending' = 'pending';
    const queued = limiter.acquire('203.0.113.5', 'reader').then((answer) => (waiting = answer));
    await Promise.resolve();
    expect(waiting).toBe('pending');

    limiter.settle('203.0.113.5', 'reader', 'succeeded');
    await expect(queued).resolves.toBeNull();
  });

  it('frees the slot without counting when the check itself broke', async () => {
    const limiter = new AuthFailureLimiter(LIMITS);
    for (let attempt = 0; attempt < LIMITS.maxPairFailures * 2; attempt++) {
      await expect(limiter.acquire('203.0.113.5', 'reader')).resolves.toBeNull();
      limiter.settle('203.0.113.5', 'reader', 'unknown');
    }
  });
});
