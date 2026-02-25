import { createClerkClient, verifyToken } from '@clerk/express';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db';
import { users, tenantUsers } from '@shared/schema';
import { eq, sql } from 'drizzle-orm';
import { cacheGet, cacheSet, cacheDel, cacheMultiGet, isRedisAvailable } from './redis';

if (!process.env.CLERK_SECRET_KEY) {
  throw new Error('CLERK_SECRET_KEY environment variable is required');
}

const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

const CLERK_JWT_KEY = process.env.CLERK_JWT_KEY || undefined;
if (CLERK_JWT_KEY) {
  console.log('[Auth] CLERK_JWT_KEY configured — using networkless JWT verification');
} else {
  console.warn('[Auth] CLERK_JWT_KEY not set — JWT verification will fetch JWKS remotely (slower). Set CLERK_JWT_KEY for ~1s faster auth.');
}

const inflightIdentity = new Map<string, Promise<any>>();

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        username: string;
        email: string;
        tier: string;
        tenantId?: string;
      };
      _rlsSet?: boolean;
      ensureRLS?: () => Promise<void>;
    }
  }
}

interface CachedClerkUser {
  id: string;
  firstName: string | null;
  lastName: string | null;
  imageUrl: string;
  primaryEmail: string;
  cachedAt: number;
}

const CLERK_CACHE_TTL_SECONDS = Math.ceil(parseInt(process.env.CLERK_CACHE_TTL_MS || '60000', 10) / 1000);
const CLERK_CACHE_MAX_SIZE = parseInt(process.env.CLERK_CACHE_MAX_SIZE || '10000', 10);
const localClerkCache = new Map<string, CachedClerkUser>();

async function getClerkUserFromCache(userId: string): Promise<CachedClerkUser | null> {
  if (isRedisAvailable()) {
    return await cacheGet<CachedClerkUser>(`clerk:user:${userId}`);
  }
  const cached = localClerkCache.get(userId);
  if (!cached) return null;
  if (Date.now() - cached.cachedAt > CLERK_CACHE_TTL_SECONDS * 1000) {
    localClerkCache.delete(userId);
    return null;
  }
  return cached;
}

async function setClerkUserInCache(userId: string, data: CachedClerkUser): Promise<void> {
  if (isRedisAvailable()) {
    await cacheSet(`clerk:user:${userId}`, data, CLERK_CACHE_TTL_SECONDS);
    return;
  }
  if (localClerkCache.size >= CLERK_CACHE_MAX_SIZE) {
    const firstKey = localClerkCache.keys().next().value;
    if (firstKey) localClerkCache.delete(firstKey);
  }
  localClerkCache.set(userId, data);
}

interface CachedDbUser {
  currentTenantId: string | null;
  tenantId: string | null;
  cachedAt: number;
}

const DB_USER_CACHE_TTL_SECONDS = Math.ceil(parseInt(process.env.DB_USER_CACHE_TTL_MS || '120000', 10) / 1000);
const localDbCache = new Map<string, CachedDbUser>();

async function getDbUserFromCache(userId: string): Promise<CachedDbUser | null> {
  if (isRedisAvailable()) {
    return await cacheGet<CachedDbUser>(`db:user:${userId}`);
  }
  const cached = localDbCache.get(userId);
  if (!cached) return null;
  if (Date.now() - cached.cachedAt > DB_USER_CACHE_TTL_SECONDS * 1000) {
    localDbCache.delete(userId);
    return null;
  }
  return cached;
}

async function setDbUserInCache(userId: string, data: CachedDbUser): Promise<void> {
  if (isRedisAvailable()) {
    await cacheSet(`db:user:${userId}`, data, DB_USER_CACHE_TTL_SECONDS);
    return;
  }
  if (localDbCache.size >= CLERK_CACHE_MAX_SIZE) {
    const firstKey = localDbCache.keys().next().value;
    if (firstKey) localDbCache.delete(firstKey);
  }
  localDbCache.set(userId, data);
}

export async function invalidateUserCache(userId: string): Promise<void> {
  if (isRedisAvailable()) {
    await cacheDel(`clerk:user:${userId}`, `db:user:${userId}`);
  }
  localClerkCache.delete(userId);
  localDbCache.delete(userId);
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2, delayMs = 250): Promise<T> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      const dbCode = err?.cause?.code;
      const isTransientDb = dbCode === '08006' || dbCode === '08003' || dbCode === '08001' ||
        err?.message?.includes('connection failure') ||
        err?.message?.includes('Connection terminated') ||
        err?.cause?.message?.includes('connection failure');
      const isTransientNetwork = err?.message?.includes('fetch failed') ||
        err?.errors?.[0]?.message === 'fetch failed' ||
        err?.message?.includes('ECONNRESET') ||
        err?.message?.includes('ETIMEDOUT');
      const isTransient = isTransientDb || isTransientNetwork;
      if (!isTransient || attempt === maxRetries) throw err;
      const label = isTransientDb ? 'DB' : 'network';
      console.warn(`[Auth] Transient ${label} error (attempt ${attempt + 1}/${maxRetries + 1}), retrying in ${delayMs * (attempt + 1)}ms...`);
      await new Promise(r => setTimeout(r, delayMs * (attempt + 1)));
    }
  }
  throw new Error('withRetry: unreachable');
}

async function fetchUserData(clerkUserId: string): Promise<{ cachedClerk: CachedClerkUser; tenantId: string | null; fetchTimings: Record<string, number> } | { error: string; status: number }> {
  const fetchTimings: Record<string, number> = {};

  let t0 = Date.now();
  let cachedClerk: CachedClerkUser | null = null;
  let cachedDb: CachedDbUser | null = null;
  
  if (isRedisAvailable()) {
    const [clerkResult, dbResult] = await cacheMultiGet<any>(
      `clerk:user:${clerkUserId}`,
      `db:user:${clerkUserId}`
    );
    cachedClerk = clerkResult as CachedClerkUser | null;
    cachedDb = dbResult as CachedDbUser | null;
  } else {
    cachedClerk = await getClerkUserFromCache(clerkUserId);
    cachedDb = await getDbUserFromCache(clerkUserId);
  }
  fetchTimings.cacheLookup = Date.now() - t0;

  if (!cachedClerk) {
    t0 = Date.now();
    const clerkUser = await withRetry(
      () => clerk.users.getUser(clerkUserId),
      2,
      300
    );
    fetchTimings.clerkApi = Date.now() - t0;
    
    if (!clerkUser) {
      return { error: 'User not found', status: 403 };
    }

    const primaryEmail = clerkUser.emailAddresses.find(email => email.id === clerkUser.primaryEmailAddressId);
    if (!primaryEmail) {
      return { error: 'User must have a primary email address', status: 400 };
    }

    cachedClerk = {
      id: clerkUser.id,
      firstName: clerkUser.firstName,
      lastName: clerkUser.lastName,
      imageUrl: clerkUser.imageUrl,
      primaryEmail: primaryEmail.emailAddress,
      cachedAt: Date.now(),
    };
    await setClerkUserInCache(clerkUserId, cachedClerk);

    withRetry(() =>
      db.insert(users).values({
        id: cachedClerk!.id,
        email: cachedClerk!.primaryEmail,
        firstName: cachedClerk!.firstName || null,
        lastName: cachedClerk!.lastName || null,
        avatarUrl: cachedClerk!.imageUrl || null,
      })
      .onConflictDoUpdate({
        target: users.id,
        set: {
          email: cachedClerk!.primaryEmail,
          firstName: cachedClerk!.firstName || null,
          lastName: cachedClerk!.lastName || null,
          avatarUrl: cachedClerk!.imageUrl || null,
          updatedAt: sql`now()`,
        }
      })
    ).catch(err => console.error('[Auth] User upsert error:', err));
  }

  let tenantId: string | null;

  if (cachedDb) {
    tenantId = cachedDb.currentTenantId || cachedDb.tenantId;
  } else {
    t0 = Date.now();
    const [dbUser, userTenant] = await withRetry(() =>
      Promise.all([
        db.select({ currentTenantId: users.currentTenantId }).from(users).where(eq(users.id, clerkUserId)).limit(1),
        db.select({ tenantId: tenantUsers.tenantId }).from(tenantUsers).where(eq(tenantUsers.userId, clerkUserId)).limit(1),
      ])
    );
    fetchTimings.dbLookup = Date.now() - t0;
    
    const currentTenantId = dbUser[0]?.currentTenantId || null;
    const firstTenantId = userTenant.length > 0 ? userTenant[0].tenantId : null;
    
    cachedDb = {
      currentTenantId,
      tenantId: firstTenantId,
      cachedAt: Date.now(),
    };
    await setDbUserInCache(clerkUserId, cachedDb);
    
    tenantId = currentTenantId || firstTenantId;
  }

  return { cachedClerk, tenantId, fetchTimings };
}

async function fetchUserDataDeduped(clerkUserId: string): Promise<{ cachedClerk: CachedClerkUser; tenantId: string | null; fetchTimings: Record<string, number> } | { error: string; status: number }> {
  const inflight = inflightIdentity.get(clerkUserId);
  if (inflight) {
    return inflight;
  }
  const promise = fetchUserData(clerkUserId).finally(() => {
    inflightIdentity.delete(clerkUserId);
  });
  inflightIdentity.set(clerkUserId, promise);
  return promise;
}

async function resolveUserIdentity(req: Request, token: string): Promise<{ cachedClerk: CachedClerkUser; tenantId: string | null; timings: Record<string, number> } | { error: string; status: number }> {
  const timings: Record<string, number> = {};
  
  const verifyOpts: any = { secretKey: process.env.CLERK_SECRET_KEY! };
  if (CLERK_JWT_KEY) {
    verifyOpts.jwtKey = CLERK_JWT_KEY;
  }
  
  let t0 = Date.now();
  const payload = await verifyToken(token, verifyOpts);
  timings.verifyToken = Date.now() - t0;
  
  if (!payload || !payload.sub) {
    return { error: 'Invalid token', status: 403 };
  }

  const clerkUserId = payload.sub;
  
  const result = await fetchUserDataDeduped(clerkUserId);
  if ('error' in result) {
    return result;
  }

  return { cachedClerk: result.cachedClerk, tenantId: result.tenantId, timings: { ...timings, ...result.fetchTimings } };
}

async function setRLS(clerkUserId: string, tenantId: string | null): Promise<number> {
  const t0 = Date.now();
  await withRetry(() =>
    db.execute(
      tenantId
        ? sql`SELECT set_config('app.current_user_id', ${clerkUserId}, false), set_config('app.current_tenant_id', ${tenantId}, false)`
        : sql`SELECT set_config('app.current_user_id', ${clerkUserId}, false)`
    )
  );
  return Date.now() - t0;
}

function buildReqUser(cachedClerk: CachedClerkUser, tenantId: string | null) {
  return {
    id: cachedClerk.id,
    username: cachedClerk.firstName && cachedClerk.lastName 
      ? `${cachedClerk.firstName} ${cachedClerk.lastName}` 
      : cachedClerk.firstName || cachedClerk.lastName || cachedClerk.primaryEmail || '',
    email: cachedClerk.primaryEmail || '',
    tier: 'basic' as const,
    tenantId: tenantId || undefined,
  };
}

export async function authenticateClerk(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  try {
    const result = await resolveUserIdentity(req, token);
    if ('error' in result) {
      return res.status(result.status).json({ error: result.error });
    }

    const { cachedClerk, tenantId, timings } = result;
    const rlsMs = await setRLS(cachedClerk.id, tenantId);
    timings.setConfig = rlsMs;

    const total = Object.values(timings).reduce((a, b) => a + b, 0);
    if (total > 2000) {
      console.warn(`[Auth] Slow auth ${total}ms: ${JSON.stringify(timings)} ${req.method} ${req.path}`);
    }

    req.user = buildReqUser(cachedClerk, tenantId);
    req._rlsSet = true;
    next();
  } catch (error) {
    console.error('Clerk authentication error:', error);
    return res.status(403).json({ error: 'Authentication failed' });
  }
}

export async function authenticateClerkDeferRLS(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  try {
    const result = await resolveUserIdentity(req, token);
    if ('error' in result) {
      return res.status(result.status).json({ error: result.error });
    }

    const { cachedClerk, tenantId, timings } = result;
    req.user = buildReqUser(cachedClerk, tenantId);
    req._rlsSet = false;

    req.ensureRLS = async () => {
      if (req._rlsSet) return;
      const rlsMs = await setRLS(cachedClerk.id, tenantId);
      req._rlsSet = true;
      timings.setConfig = rlsMs;
      const total = Object.values(timings).reduce((a, b) => a + b, 0);
      if (total > 2000) {
        console.warn(`[Auth] Slow auth+RLS ${total}ms: ${JSON.stringify(timings)} ${req.method} ${req.path}`);
      }
    };

    const total = Object.values(timings).reduce((a, b) => a + b, 0);
    if (total > 1000) {
      console.warn(`[Auth] Slow identity ${total}ms: ${JSON.stringify(timings)} ${req.method} ${req.path}`);
    }

    next();
  } catch (error) {
    console.error('Clerk authentication error:', error);
    return res.status(403).json({ error: 'Authentication failed' });
  }
}

// Authorization middleware for resource ownership
export function authorizeUser(req: Request, res: Response, next: NextFunction) {
  const userId = req.params.userId; // Only accept from URL path, not body
  
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  if (!userId || req.user.id !== userId) {
    return res.status(403).json({ error: 'Access denied - insufficient permissions' });
  }

  next();
}

// Note: Authorization is now handled by RLS policies
// The RLS policies automatically enforce tenant-based access control
// No additional authorization middleware needed for tenant-scoped resources

// Helper function to get current user from Clerk
export async function getCurrentClerkUser(userId: string) {
  try {
    return await clerk.users.getUser(userId);
  } catch (error) {
    console.error('Error fetching Clerk user:', error);
    return null;
  }
}