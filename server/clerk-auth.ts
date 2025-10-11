import { createClerkClient, verifyToken } from '@clerk/express';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db';
import { users, tenantUsers } from '@shared/schema';
import { eq, sql } from 'drizzle-orm';

// Initialize Clerk
if (!process.env.CLERK_SECRET_KEY) {
  throw new Error('CLERK_SECRET_KEY environment variable is required');
}

const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

// Extend Request type to include Clerk user (restore global type augmentation)
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        username: string;
        email: string;
        tier: string;
      };
    }
  }
}

// Clerk authentication middleware
export async function authenticateClerk(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  try {
    // Verify JWT token directly
    const payload = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY! });
    
    if (!payload || !payload.sub) {
      return res.status(403).json({ error: 'Invalid token' });
    }

    // Get user details from Clerk
    const clerkUser = await clerk.users.getUser(payload.sub);
    
    if (!clerkUser) {
      return res.status(403).json({ error: 'User not found' });
    }

    // Get or create user in our database
    let dbUser = await db.select().from(users).where(eq(users.id, clerkUser.id as any)).limit(1);
    
    // If user doesn't exist in our DB, create them
    if (dbUser.length === 0) {
      const primaryEmail = clerkUser.emailAddresses.find(email => email.id === clerkUser.primaryEmailAddressId);
      if (!primaryEmail) {
        return res.status(400).json({ error: 'User must have a primary email address' });
      }

      try {
        // Create user with Clerk ID as the database ID
        const newUser = await db.insert(users).values({
          id: clerkUser.id,
          email: primaryEmail.emailAddress,
          firstName: clerkUser.firstName || null,
          lastName: clerkUser.lastName || null,
          avatarUrl: clerkUser.imageUrl || null,
        }).returning();
        
        dbUser = newUser;
      } catch (insertError: any) {
        // If user already exists (e.g., deletion didn't complete), update instead
        if (insertError?.code === '23505') {
          console.log(`User ${clerkUser.id} already exists, updating instead`);
          const updatedUser = await db.update(users)
            .set({
              email: primaryEmail.emailAddress,
              firstName: clerkUser.firstName || null,
              lastName: clerkUser.lastName || null,
              avatarUrl: clerkUser.imageUrl || null,
              currentTenantId: null, // Reset tenant association
              updatedAt: sql`now()`,
            })
            .where(eq(users.id, clerkUser.id as any))
            .returning();
          
          dbUser = updatedUser;
        } else {
          throw insertError;
        }
      }
    }

    // Set user context for RLS policies
    await db.execute(sql`SELECT set_config('app.current_user_id', ${clerkUser.id as any}, true)`);
    
    // Get current tenant for the user  
    const userTenant = await db.select().from(tenantUsers).where(eq(tenantUsers.userId, clerkUser.id as any)).limit(1);
    
    // Set tenant context for RLS policies
    // Use currentTenantId from user record, or fall back to first tenant membership
    const tenantId = dbUser[0]?.currentTenantId || (userTenant.length > 0 ? userTenant[0].tenantId : null);
    if (tenantId) {
      await db.execute(sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`);
    }
    
    // Set user context for subsequent middleware/routes
    req.user = {
      id: clerkUser.id,
      username: clerkUser.firstName && clerkUser.lastName 
        ? `${clerkUser.firstName} ${clerkUser.lastName}` 
        : clerkUser.firstName || clerkUser.lastName || clerkUser.emailAddresses[0]?.emailAddress || '',
      email: clerkUser.emailAddresses[0]?.emailAddress || '',
      tier: 'basic', // Default tier for new users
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