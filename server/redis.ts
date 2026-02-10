import { Redis } from '@upstash/redis';

if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
  console.warn('[Redis] UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN not set. Redis features will be disabled.');
}

const redis = process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  ? new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
    })
  : null;

export function isRedisAvailable(): boolean {
  return redis !== null;
}

export async function redisHealthCheck(): Promise<boolean> {
  if (!redis) return false;
  try {
    const pong = await redis.ping();
    return pong === 'PONG';
  } catch (error) {
    console.error('[Redis] Health check failed:', error);
    return false;
  }
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  if (!redis) return null;
  try {
    const value = await redis.get<T>(key);
    return value;
  } catch (error) {
    console.error(`[Redis] Cache GET error for key ${key}:`, error);
    return null;
  }
}

export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<boolean> {
  if (!redis) return false;
  try {
    await redis.set(key, value, { ex: ttlSeconds });
    return true;
  } catch (error) {
    console.error(`[Redis] Cache SET error for key ${key}:`, error);
    return false;
  }
}

export async function cacheMultiGet<T>(...keys: string[]): Promise<(T | null)[]> {
  if (!redis || keys.length === 0) return keys.map(() => null);
  try {
    const results = await redis.mget<(T | null)[]>(...keys);
    return results;
  } catch (error) {
    console.error(`[Redis] Cache MGET error for keys ${keys.join(', ')}:`, error);
    return keys.map(() => null);
  }
}

export async function cacheDel(...keys: string[]): Promise<boolean> {
  if (!redis) return false;
  try {
    if (keys.length === 0) return true;
    await redis.del(...keys);
    return true;
  } catch (error) {
    console.error(`[Redis] Cache DEL error for keys ${keys.join(', ')}:`, error);
    return false;
  }
}

export async function acquireLock(lockKey: string, ttlSeconds: number, lockValue?: string): Promise<string | null> {
  if (!redis) return null;
  const value = lockValue || `lock:${Date.now()}:${Math.random().toString(36).slice(2)}`;
  try {
    const result = await redis.set(lockKey, value, { nx: true, ex: ttlSeconds });
    return result === 'OK' ? value : null;
  } catch (error) {
    console.error(`[Redis] Lock acquire error for key ${lockKey}:`, error);
    return null;
  }
}

export async function renewLock(lockKey: string, lockValue: string, ttlSeconds: number): Promise<boolean> {
  if (!redis) return false;
  try {
    const script = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("expire", KEYS[1], ARGV[2])
      else
        return 0
      end
    `;
    const result = await redis.eval(script, [lockKey], [lockValue, String(ttlSeconds)]);
    return result === 1;
  } catch (error) {
    console.error(`[Redis] Lock renew error for key ${lockKey}:`, error);
    return false;
  }
}

export async function releaseLock(lockKey: string, lockValue: string): Promise<boolean> {
  if (!redis) return false;
  try {
    const script = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
      else
        return 0
      end
    `;
    const result = await redis.eval(script, [lockKey], [lockValue]);
    return result === 1;
  } catch (error) {
    console.error(`[Redis] Lock release error for key ${lockKey}:`, error);
    return false;
  }
}

export async function rateLimitCheck(
  key: string,
  windowSeconds: number,
  maxRequests: number
): Promise<{ allowed: boolean; remaining: number; resetMs: number }> {
  if (!redis) {
    return { allowed: true, remaining: maxRequests, resetMs: 0 };
  }

  try {
    const now = Date.now();
    const windowStart = now - windowSeconds * 1000;
    const member = `${now}:${Math.random().toString(36).slice(2, 8)}`;

    const pipeline = redis.pipeline();
    pipeline.zremrangebyscore(key, 0, windowStart);
    pipeline.zadd(key, { score: now, member });
    pipeline.zcard(key);
    pipeline.expire(key, windowSeconds);

    const results = await pipeline.exec();
    const count = (results[2] as number) || 0;

    const allowed = count <= maxRequests;
    const remaining = Math.max(0, maxRequests - count);

    const oldestResult = await redis.zrange(key, 0, 0, { withScores: true });
    const oldestScore = oldestResult.length >= 2 ? Number(oldestResult[1]) : now;
    const resetMs = Math.max(0, oldestScore + windowSeconds * 1000 - now);

    return { allowed, remaining, resetMs };
  } catch (error) {
    console.error(`[Redis] Rate limit check error for key ${key}:`, error);
    return { allowed: true, remaining: maxRequests, resetMs: 0 };
  }
}

export async function queuePush(queueKey: string, item: unknown): Promise<boolean> {
  if (!redis) return false;
  try {
    await redis.lpush(queueKey, JSON.stringify(item));
    return true;
  } catch (error) {
    console.error(`[Redis] Queue push error for key ${queueKey}:`, error);
    return false;
  }
}

export async function queuePop<T>(queueKey: string): Promise<T | null> {
  if (!redis) return null;
  try {
    const value = await redis.rpop(queueKey);
    if (!value) return null;
    return typeof value === 'string' ? JSON.parse(value) : value as T;
  } catch (error) {
    console.error(`[Redis] Queue pop error for key ${queueKey}:`, error);
    return null;
  }
}

export async function queueLength(queueKey: string): Promise<number> {
  if (!redis) return 0;
  try {
    return await redis.llen(queueKey);
  } catch (error) {
    console.error(`[Redis] Queue length error for key ${queueKey}:`, error);
    return 0;
  }
}

export async function incrBy(key: string, amount: number = 1): Promise<number> {
  if (!redis) return 0;
  try {
    return await redis.incrby(key, amount);
  } catch (error) {
    console.error(`[Redis] INCRBY error for key ${key}:`, error);
    return 0;
  }
}

export async function getCounter(key: string): Promise<number> {
  if (!redis) return 0;
  try {
    const val = await redis.get<number>(key);
    return val || 0;
  } catch (error) {
    console.error(`[Redis] GET counter error for key ${key}:`, error);
    return 0;
  }
}

export { redis };
