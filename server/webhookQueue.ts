import { cacheGet, cacheSet, incrBy, acquireLock, releaseLock, isRedisAvailable } from './redis';
import { storage } from './storage';

interface WebhookJob {
  id: string;
  type: 'single' | 'batch';
  webhookUrl: string;
  payload: any;
  requestId: string;
  batchId?: string;
  batchRequestIds?: string[];
  tenantId: string;
  userId: string;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: number;
  createdAt: number;
}

interface CircuitBreakerState {
  failures: number;
  lastFailureAt: number;
  state: 'closed' | 'open' | 'half-open';
  openedAt?: number;
}

const MAX_ATTEMPTS = parseInt(process.env.WEBHOOK_MAX_RETRIES || '3', 10);
const CIRCUIT_BREAKER_THRESHOLD = parseInt(process.env.WEBHOOK_CB_THRESHOLD || '5', 10);
const CIRCUIT_BREAKER_RESET_MS = parseInt(process.env.WEBHOOK_CB_RESET_MS || '60000', 10);
const QUEUE_POLL_MS = parseInt(process.env.WEBHOOK_QUEUE_POLL_MS || '5000', 10);
const WEBHOOK_TIMEOUT_MS = parseInt(process.env.WEBHOOK_TIMEOUT_MS || '120000', 10);

const CB_KEY = 'webhook:circuit_breaker';
const QUEUE_KEY = 'webhook:queue';
const PROCESSING_KEY = 'webhook:processing';

let localQueue: WebhookJob[] = [];
let processingTimer: NodeJS.Timeout | null = null;
let isProcessing = false;

async function getCircuitBreakerState(): Promise<CircuitBreakerState> {
  if (isRedisAvailable()) {
    const state = await cacheGet<CircuitBreakerState>(CB_KEY);
    if (state) return state;
  }
  return { failures: 0, lastFailureAt: 0, state: 'closed' };
}

async function setCircuitBreakerState(state: CircuitBreakerState): Promise<void> {
  if (isRedisAvailable()) {
    await cacheSet(CB_KEY, state, 300);
  }
}

async function recordFailure(): Promise<CircuitBreakerState> {
  const state = await getCircuitBreakerState();
  state.failures++;
  state.lastFailureAt = Date.now();

  if (state.failures >= CIRCUIT_BREAKER_THRESHOLD) {
    state.state = 'open';
    state.openedAt = Date.now();
    console.warn(`[WebhookQueue] Circuit breaker OPENED after ${state.failures} failures`);
  }

  await setCircuitBreakerState(state);
  return state;
}

async function recordSuccess(): Promise<void> {
  const state = await getCircuitBreakerState();
  if (state.state === 'half-open' || state.failures > 0) {
    await setCircuitBreakerState({ failures: 0, lastFailureAt: 0, state: 'closed' });
    if (state.state === 'half-open') {
      console.log('[WebhookQueue] Circuit breaker CLOSED after successful request');
    }
  }
}

async function isCircuitOpen(): Promise<boolean> {
  const state = await getCircuitBreakerState();

  if (state.state === 'closed') return false;

  if (state.state === 'open' && state.openedAt) {
    const elapsed = Date.now() - state.openedAt;
    if (elapsed >= CIRCUIT_BREAKER_RESET_MS) {
      state.state = 'half-open';
      await setCircuitBreakerState(state);
      console.log('[WebhookQueue] Circuit breaker entering HALF-OPEN state');
      return false;
    }
  }

  return state.state === 'open';
}

function getBackoffDelay(attempt: number): number {
  const baseDelay = 2000;
  const maxDelay = 30000;
  const delay = Math.min(baseDelay * Math.pow(2, attempt - 1), maxDelay);
  const jitter = Math.random() * 1000;
  return delay + jitter;
}

export async function enqueueWebhookJob(job: Omit<WebhookJob, 'id' | 'attempts' | 'maxAttempts' | 'nextAttemptAt' | 'createdAt'>): Promise<string> {
  const fullJob: WebhookJob = {
    ...job,
    id: `wh:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
    attempts: 0,
    maxAttempts: MAX_ATTEMPTS,
    nextAttemptAt: Date.now(),
    createdAt: Date.now(),
  };

  if (isRedisAvailable()) {
    const currentJobs = await cacheGet<WebhookJob[]>(QUEUE_KEY) || [];
    currentJobs.push(fullJob);
    await cacheSet(QUEUE_KEY, currentJobs, 3600);
  } else {
    localQueue.push(fullJob);
  }

  console.log(`[WebhookQueue] Enqueued job ${fullJob.id} (type: ${fullJob.type}, request: ${fullJob.requestId})`);
  return fullJob.id;
}

async function executeWebhookCall(job: WebhookJob): Promise<boolean> {
  try {
    const response = await fetch(job.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(job.payload),
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Webhook failed: ${response.statusText} - ${errorText}`);
    }

    return true;
  } catch (error) {
    throw error;
  }
}

async function processJob(job: WebhookJob): Promise<void> {
  job.attempts++;

  const circuitOpen = await isCircuitOpen();
  if (circuitOpen) {
    job.nextAttemptAt = Date.now() + CIRCUIT_BREAKER_RESET_MS;
    console.log(`[WebhookQueue] Circuit open, deferring job ${job.id} for ${CIRCUIT_BREAKER_RESET_MS}ms`);
    return;
  }

  try {
    if (job.attempts === 1) {
      if (job.type === 'single') {
        await storage.updateContentRequest(job.requestId, {
          status: "processing",
          startedAt: new Date(),
          progressDetail: "Sending request to klouter.ai generation service...",
        });
      }
    } else {
      if (job.type === 'single') {
        await storage.updateContentRequest(job.requestId, {
          progressDetail: `Retrying... (attempt ${job.attempts}/${job.maxAttempts})`,
        });
      }
    }

    await executeWebhookCall(job);
    await recordSuccess();

    console.log(`[WebhookQueue] Job ${job.id} completed successfully (attempt ${job.attempts})`);

    job.maxAttempts = 0;
  } catch (error: any) {
    const cbState = await recordFailure();
    console.error(`[WebhookQueue] Job ${job.id} failed (attempt ${job.attempts}/${job.maxAttempts}): ${error.message}`);

    if (job.attempts >= job.maxAttempts) {
      console.error(`[WebhookQueue] Job ${job.id} exhausted all retries, marking as failed`);

      if (job.type === 'single') {
        await storage.updateContentRequest(job.requestId, {
          status: "failed",
          completedAt: new Date(),
          errorMessage: error.message || "Failed to call generation service after retries",
          errorDetails: {
            error: error.message,
            attempts: job.attempts,
            circuitBreakerState: cbState.state,
            timestamp: new Date().toISOString(),
          },
        });
      } else if (job.type === 'batch' && job.batchRequestIds) {
        for (const reqId of job.batchRequestIds) {
          await storage.updateContentRequest(reqId, {
            status: "failed",
            completedAt: new Date(),
            errorMessage: error.message || "Failed to call batch generation service after retries",
          });
        }
      }

      job.maxAttempts = 0;
    } else {
      const delay = getBackoffDelay(job.attempts);
      job.nextAttemptAt = Date.now() + delay;
      console.log(`[WebhookQueue] Job ${job.id} will retry in ${Math.round(delay / 1000)}s`);
    }
  }
}

async function processQueue(): Promise<void> {
  if (isProcessing) return;
  isProcessing = true;

  try {
    let jobs: WebhookJob[];

    if (isRedisAvailable()) {
      const lockValue = await acquireLock(PROCESSING_KEY, 30);
      if (!lockValue) {
        return;
      }

      try {
        jobs = await cacheGet<WebhookJob[]>(QUEUE_KEY) || [];
        if (jobs.length === 0) return;

        const now = Date.now();
        const readyJobs = jobs.filter(j => j.nextAttemptAt <= now && j.maxAttempts > 0);
        const pendingJobs = jobs.filter(j => j.nextAttemptAt > now && j.maxAttempts > 0);

        for (const job of readyJobs) {
          await processJob(job);
          if (job.maxAttempts > 0) {
            pendingJobs.push(job);
          }
        }

        await cacheSet(QUEUE_KEY, pendingJobs, 3600);
      } finally {
        await releaseLock(PROCESSING_KEY, lockValue);
      }
    } else {
      jobs = [...localQueue];
      if (jobs.length === 0) return;

      const now = Date.now();
      const readyJobs = jobs.filter(j => j.nextAttemptAt <= now && j.maxAttempts > 0);

      for (const job of readyJobs) {
        await processJob(job);
      }

      localQueue = localQueue.filter(j => j.maxAttempts > 0);
    }
  } catch (error) {
    console.error('[WebhookQueue] Error processing queue:', error);
  } finally {
    isProcessing = false;
  }
}

export function startWebhookQueueProcessor(): void {
  if (processingTimer) return;

  console.log(`[WebhookQueue] Starting processor (poll interval: ${QUEUE_POLL_MS}ms, max retries: ${MAX_ATTEMPTS})`);
  processingTimer = setInterval(processQueue, QUEUE_POLL_MS);
  setTimeout(processQueue, 1000);
}

export function stopWebhookQueueProcessor(): void {
  if (processingTimer) {
    clearInterval(processingTimer);
    processingTimer = null;
    console.log('[WebhookQueue] Processor stopped');
  }
}

export async function getQueueStatus(): Promise<{
  queueLength: number;
  circuitBreaker: CircuitBreakerState;
}> {
  let queueLength = 0;

  if (isRedisAvailable()) {
    const jobs = await cacheGet<WebhookJob[]>(QUEUE_KEY);
    queueLength = jobs?.length || 0;
  } else {
    queueLength = localQueue.filter(j => j.maxAttempts > 0).length;
  }

  const circuitBreaker = await getCircuitBreakerState();

  return { queueLength, circuitBreaker };
}
