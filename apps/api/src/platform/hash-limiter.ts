/** Raised when too many password hashes are already running or queued. */
export class HashCapacityError extends Error {
  constructor() {
    super("Password hashing capacity exceeded");
    this.name = "HashCapacityError";
  }
}

/**
 * Caps concurrent password-hash work (scrypt uses ~32 MiB and the libuv
 * thread pool per hash; gap SG-3). Extra work waits in a short queue; beyond
 * that it is rejected so callers can answer 503 instead of piling up.
 */
export class HashLimiter {
  private active = 0;
  private readonly waiting: Array<() => void> = [];
  private readonly maxConcurrent: number;
  private readonly maxQueued: number;

  constructor(maxConcurrent: number, maxQueued: number) {
    this.maxConcurrent = maxConcurrent;
    this.maxQueued = maxQueued;
  }

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) {
      if (this.waiting.length >= this.maxQueued) throw new HashCapacityError();
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.active += 1;
    }
    try {
      return await work();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active -= 1;
    }
  }
}

export const HASH_LIMITER = Symbol("HASH_LIMITER");
