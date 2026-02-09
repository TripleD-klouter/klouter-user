import { createClerkClient, verifyToken } from '@clerk/express';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db';
import { users, tenantUsers } from '@shared/schema';
import { eq, sql } from 'drizzle-orm';
import { cacheGet, cacheSet, cacheDel, isRedisAvailable } from './redis';

if (!process.env.CLERK_SECRET_KEY) {
  throw new Error('CLERK_SECRET_KEY environment variable is required');
}

const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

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

const DB_USER_CACHE_TTL_SECONDS = Math.ceil(parseInt(process.env.DB_USER_CACHE_TTL_MS || '30000', 10) / 1000);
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

export async function authenticateClerk(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  try {
    const payload = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY! });
    
    if (!payload || !payload.sub) {
      return res.status(403).json({ error: 'Invalid token' });
    }

    const clerkUserId = payload.sub;
    let cachedClerk = await getClerkUserFromCache(clerkUserId);

    if (!cachedClerk) {
      const clerkUser = await withRetry(
        () => clerk.users.getUser(clerkUserId),
        2,
        300
      );
      
      if (!clerkUser) {
        return res.status(403).json({ error: 'User not found' });
      }

      const primaryEmail = clerkUser.emailAddresses.find(email => email.id === clerkUser.primaryEmailAddressId);
      if (!primaryEmail) {
        return res.status(400).json({ error: 'User must have a primary email address' });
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

      await withRetry(() =>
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
      );
    }

    let cachedDb = await getDbUserFromCache(clerkUserId);
    let tenantId: string | null;

    if (cachedDb) {
      tenantId = cachedDb.currentTenantId || cachedDb.tenantId;
    } else {
      const [dbUser, userTenant] = await withRetry(() =>
        Promise.all([
          db.select({ currentTenantId: users.currentTenantId }).from(users).where(eq(users.id, clerkUserId)).limit(1),
          db.select({ tenantId: tenantUsers.tenantId }).from(tenantUsers).where(eq(tenantUsers.userId, clerkUserId)).limit(1),
        ])
      );
      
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

    await withRetry(() =>
      Promise.resolve().then(async () => {
        await db.execute(sql`SELECT set_config('app.current_user_id', ${clerkUserId}, true)`);
        if (tenantId) {
          await db.execute(sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`);
        }
      })
    );
    
    req.user = {
      id: cachedClerk.id,
      username: cachedClerk.firstName && cachedClerk.lastName 
        ? `${cachedClerk.firstName} ${cachedClerk.lastName}` 
        : cachedClerk.firstName || cachedClerk.lastName || cachedClerk.primaryEmail || '',
      email: cachedClerk.primaryEmail || '',
      tier: 'basic',
      tenantId: tenantId || undefined,
    };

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