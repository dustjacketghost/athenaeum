/** Spaces out the start of upstream calls so the whole add-on stays under AudiobookDB's per-second limit. */
export class Pacer {
  private readonly minIntervalMs: number;
  private nextStartAt = 0;

  constructor(minIntervalMs: number) {
    this.minIntervalMs = minIntervalMs;
  }

  async wait(): Promise<void> {
    const now = Date.now();
    const startAt = Math.max(now, this.nextStartAt);
    this.nextStartAt = startAt + this.minIntervalMs;
    if (startAt > now) await new Promise((resolve) => setTimeout(resolve, startAt - now));
  }
}
