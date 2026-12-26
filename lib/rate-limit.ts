export const MAX_KEYS_PER_BUCKET = 2000;

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

type RateLimitStore = Map<string, Map<string, RateLimitEntry>>;

declare global {
  // eslint-disable-next-line no-var
  var __trickwiseRateLimitStore: RateLimitStore | undefined;
}

function getStore(): RateLimitStore {
  if (!globalThis.__trickwiseRateLimitStore) {
    globalThis.__trickwiseRateLimitStore = new Map<string, Map<string, RateLimitEntry>>();
  }
  return globalThis.__trickwiseRateLimitStore;
}

function pruneBucket(bucketMap: Map<string, RateLimitEntry>, now: number): void {
  for (const [key, entry] of bucketMap) {
    if (entry.resetAt <= now) {
      bucketMap.delete(key);
    }
  }
  while (bucketMap.size >= MAX_KEYS_PER_BUCKET) {
    const oldestKey = bucketMap.keys().next().value;
    if (oldestKey === undefined) break;
    bucketMap.delete(oldestKey);
  }
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

/**
 * Bounded in-memory fixed-window rate limiter per (bucket, key).
 * Automatically prunes expired entries and evicts oldest keys once
 * `MAX_KEYS_PER_BUCKET` is reached so memory remains strictly capped.
 */
export function checkRateLimit(
  bucket: string,
  key: string,
  maxRequests: number,
  windowMs: number,
): RateLimitResult {
  const safeMax = Math.max(1, Math.floor(maxRequests));
  const safeWindow = Math.max(1000, Math.floor(windowMs));
  const now = Date.now();
  const normalizedKey = (key || "unknown").slice(0, 128);

  const store = getStore();
  let bucketMap = store.get(bucket);
  if (!bucketMap) {
    bucketMap = new Map<string, RateLimitEntry>();
    store.set(bucket, bucketMap);
  }

  const existing = bucketMap.get(normalizedKey);
  if (!existing || existing.resetAt <= now) {
    if (!existing && bucketMap.size >= MAX_KEYS_PER_BUCKET) {
      pruneBucket(bucketMap, now);
    }
    bucketMap.set(normalizedKey, {
      count: 1,
      resetAt: now + safeWindow,
    });
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: safeMax - 1,
    };
  }

  if (existing.count >= safeMax) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return {
      allowed: false,
      retryAfterSeconds,
      remaining: 0,
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: Math.max(0, safeMax - existing.count),
  };
}
