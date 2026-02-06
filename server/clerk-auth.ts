import { createClerkClient, verifyToken } from '@clerk/express';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db';
import { users, tenantUsers } from '@shared/schema';
import { eq, sql } from 'drizzle-orm';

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

const CLERK_CACHE_TTL_MS = parseInt(process.env.CLERK_CACHE_TTL_MS || '60000', 10);
const CLERK_CACHE_MAX_SIZE = parseInt(process.env.CLERK_CACHE_MAX_SIZE || '10000', 10);
const clerkUserCache = new Map<string, CachedClerkUser>();

function getClerkUserFromCache(userId: string): CachedClerkUser | null {
  const cached = clerkUserCache.get(userId);
  if (!cached) return null;
  if (Date.now() - cached.cachedAt > CLERK_CACHE_TTL_MS) {
    clerkUserCache.delete(userId);
    return null;
  }
  return cached;
}

function setClerkUserInCache(userId: string, data: CachedClerkUser): void {
  if (clerkUserCache.size >= CLERK_CACHE_MAX_SIZE) {
    const firstKey = clerkUserCache.keys().next().value;
    if (firstKey) clerkUserCache.delete(firstKey);
  }
  clerkUserCache.set(userId, data);
}

interface CachedDbUser {
  currentTenantId: string | null;
  tenantId: string | null;
  cachedAt: number;
}

const DB_USER_CACHE_TTL_MS = parseInt(process.env.DB_USER_CACHE_TTL_MS || '30000', 10);
const dbUserCache = new Map<string, CachedDbUser>();

function getDbUserFromCache(userId: string): CachedDbUser | null {
  const cached = dbUserCache.get(userId);
  if (!cached) return null;
  if (Date.now() - cached.cachedAt > DB_USER_CACHE_TTL_MS) {
    dbUserCache.delete(userId);
    return null;
  }
  return cached;
}

function setDbUserInCache(userId: string, data: CachedDbUser): void {
  if (dbUserCache.size >= CLERK_CACHE_MAX_SIZE) {
    const firstKey = dbUserCache.keys().next().value;
    if (firstKey) dbUserCache.delete(firstKey);
  }
  dbUserCache.set(userId, data);
}

export function invalidateUserCache(userId: string): void {
  clerkUserCache.delete(userId);
  dbUserCache.delete(userId);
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
    let cachedClerk = getClerkUserFromCache(clerkUserId);

    if (!cachedClerk) {
      const clerkUser = await clerk.users.getUser(clerkUserId);
      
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
      setClerkUserInCache(clerkUserId, cachedClerk);

      await db.insert(users).values({
        id: cachedClerk.id,
        email: cachedClerk.primaryEmail,
        firstName: cachedClerk.firstName || null,
        lastName: cachedClerk.lastName || null,
        avatarUrl: cachedClerk.imageUrl || null,
      })
      .onConflictDoUpdate({
        target: users.id,
        set: {
          email: cachedClerk.primaryEmail,
          firstName: cachedClerk.firstName || null,
          lastName: cachedClerk.lastName || null,
          avatarUrl: cachedClerk.imageUrl || null,
          updatedAt: sql`now()`,
        }
      });
    }

    let cachedDb = getDbUserFromCache(clerkUserId);
    let tenantId: string | null;

    if (cachedDb) {
      tenantId = cachedDb.currentTenantId || cachedDb.tenantId;
    } else {
      const dbUser = await db.select({ currentTenantId: users.currentTenantId }).from(users).where(eq(users.id, clerkUserId)).limit(1);
      const userTenant = await db.select({ tenantId: tenantUsers.tenantId }).from(tenantUsers).where(eq(tenantUsers.userId, clerkUserId)).limit(1);
      
      const currentTenantId = dbUser[0]?.currentTenantId || null;
      const firstTenantId = userTenant.length > 0 ? userTenant[0].tenantId : null;
      
      cachedDb = {
        currentTenantId,
        tenantId: firstTenantId,
        cachedAt: Date.now(),
      };
      setDbUserInCache(clerkUserId, cachedDb);
      
      tenantId = currentTenantId || firstTenantId;
    }

    await db.execute(sql`SELECT set_config('app.current_user_id', ${clerkUserId}, true)`);
    if (tenantId) {
      await db.execute(sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`);
    }
    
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