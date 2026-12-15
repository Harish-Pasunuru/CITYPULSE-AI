// In-process abuse and cost controls.
//
// These guards are deliberately conservative and dependency-free: the app has no auth system
// yet, so limits are keyed by a caller-supplied scope (normally the client IP) and enforced in
// the same Node.js process that owns the provider key. They are not a substitute for provider
// quotas; they keep one browser tab from exhausting the account.

export interface RateLimitOptions {
  /** Requests allowed per rolling window. */
  maxRequests: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

interface Bucket {
  stamps: number[];
}

const buckets = new Map<string, Bucket>();

function prune(bucket: Bucket, now: number, windowMs: number): void {
  const cutoff = now - windowMs;
  bucket.stamps = bucket.stamps.filter((stamp) => stamp > cutoff);
}

/** True when the scope has exhausted its rolling allowance. */
export function consumeRateLimit(scope: string, options: RateLimitOptions, now = Date.now()): boolean {
  if (!scope || options.maxRequests <= 0) return false;
  const bucket = buckets.get(scope) ?? { stamps: [] };
  prune(bucket, now, options.windowMs);
  if (bucket.stamps.length >= options.maxRequests) {
    buckets.set(scope, bucket);
    return true;
  }
  bucket.stamps.push(now);
  buckets.set(scope, bucket);
  return false;
}

/** Remaining requests in the current window (for honest UI copy). */
export function remainingRateLimit(scope: string, options: RateLimitOptions, now = Date.now()): number {
  const bucket = buckets.get(scope);
  if (!bucket) return options.maxRequests;
  prune(bucket, now, options.windowMs);
  return Math.max(0, options.maxRequests - bucket.stamps.length);
}

/** Test helper: forget all buckets. */
export function resetRateLimits(): void {
  buckets.clear();
}

let activeCalls = 0;

/** Acquire a concurrency slot; returns a release function. */
export function acquireConcurrencySlot(limit: number): (() => void) | null {
  if (limit <= 0) return () => undefined;
  if (activeCalls >= limit) return null;
  activeCalls += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeCalls = Math.max(0, activeCalls - 1);
  };
}

export function activeAiCalls(): number {
  return activeCalls;
}

export function resetAiConcurrency(): void {
  activeCalls = 0;
}
