import { db } from './db';
import { contentRequests } from '@shared/schema';
import { and, or, eq, lt } from 'drizzle-orm';
import { storage } from './storage';
import { acquireLock, releaseLock } from './redis';

const STALE_TIMEOUT_MINUTES = parseInt(process.env.STALE_REQUEST_TIMEOUT_MINUTES || '15', 10);
const CHECK_INTERVAL_MS = parseInt(process.env.STALE_CHECK_INTERVAL_MS || '300000', 10);
const LOCK_KEY = 'lock:stale_request_checker';

let checkTimer: NodeJS.Timeout | null = null;

async function withDbRetry<T>(fn: () => Promise<T>, maxRetries = 2, delayMs = 500): Promise<T> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      const code = err?.cause?.code || err?.code;
      const isTransient = code === '08006' || code === '08003' || code === '08001' ||
        err?.message?.includes('connection failure') ||
        err?.cause?.message?.includes('connection failure') ||
        err?.message?.includes('Connection terminated');
      if (!isTransient || attempt === maxRetries) throw err;
      console.warn(`[StaleChecker] Transient DB error (attempt ${attempt + 1}/${maxRetries + 1}), retrying in ${delayMs * (attempt + 1)}ms...`);
      await new Promise(r => setTimeout(r, delayMs * (attempt + 1)));
    }
  }
  throw new Error('withDbRetry: unreachable');
}

async function checkStaleRequests(): Promise<{ markedAsFailed: number }> {
  const lockValue = await acquireLock(LOCK_KEY, 60);
  if (!lockValue) {
    return { markedAsFailed: 0 };
  }

  try {
    const cutoff = new Date(Date.now() - STALE_TIMEOUT_MINUTES * 60 * 1000);

    const staleRequests = await withDbRetry(() =>
      db
        .select()
        .from(contentRequests)
        .where(
          and(
            or(
              eq(contentRequests.status, 'pending'),
              eq(contentRequests.status, 'processing')
            ),
            lt(contentRequests.createdAt, cutoff)
          )
        )
    );

    if (staleRequests.length === 0) {
      return { markedAsFailed: 0 };
    }

    console.log(`[StaleChecker] Found ${staleRequests.length} stale requests, marking as failed`);

    for (const request of staleRequests) {
      await storage.updateContentRequest(request.id, {
        status: 'failed',
        errorMessage: 'Request timed out - generation service may have failed',
        errorDetails: { reason: 'stale_timeout', originalStatus: request.status },
      });
    }

    return { markedAsFailed: staleRequests.length };
  } catch (error) {
    console.error('[StaleChecker] Error checking stale requests:', error);
    return { markedAsFailed: 0 };
  } finally {
    await releaseLock(LOCK_KEY, lockValue || '');
  }
}

export function startStaleRequestChecker(): void {
  if (checkTimer) return;

  console.log(`[StaleChecker] Starting (interval: ${CHECK_INTERVAL_MS / 1000}s, timeout: ${STALE_TIMEOUT_MINUTES}m)`);

  checkTimer = setInterval(async () => {
    try {
      const result = await checkStaleRequests();
      if (result.markedAsFailed > 0) {
        console.log(`[StaleChecker] Marked ${result.markedAsFailed} stale requests as failed`);
      }
    } catch (error) {
      console.error('[StaleChecker] Unhandled error:', error);
    }
  }, CHECK_INTERVAL_MS);

  setTimeout(async () => {
    try {
      const result = await checkStaleRequests();
      if (result.markedAsFailed > 0) {
        console.log(`[StaleChecker] Initial check: marked ${result.markedAsFailed} stale requests as failed`);
      }
    } catch (error) {
      console.error('[StaleChecker] Initial check error:', error);
    }
  }, 60000);
}

export function stopStaleRequestChecker(): void {
  if (checkTimer) {
    clearInterval(checkTimer);
    checkTimer = null;
    console.log('[StaleChecker] Stopped');
  }
}
