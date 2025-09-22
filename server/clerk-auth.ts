import { Clerk } from '@clerk/clerk-sdk-node';
import type { Request, Response, NextFunction } from 'express';
import { storage } from './storage';

// Initialize Clerk
if (!process.env.CLERK_SECRET_KEY) {
  throw new Error('CLERK_SECRET_KEY environment variable is required');
}

const clerk = Clerk({ secretKey: process.env.CLERK_SECRET_KEY });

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
    // Verify the JWT token with Clerk
    const payload = await clerk.verifyToken(token);
    
    if (!payload || !payload.sub) {
      return res.status(403).json({ error: 'Invalid token' });
    }

    // Get user details from Clerk
    const clerkUser = await clerk.users.getUser(payload.sub);
    
    if (!clerkUser) {
      return res.status(403).json({ error: 'User not found' });
    }

    // Get or create user in our database
    let dbUser = await storage.getUser(clerkUser.id);
    
    // If user doesn't exist in our DB, create them
    if (!dbUser) {
      const primaryEmail = clerkUser.emailAddresses.find(email => email.id === clerkUser.primaryEmailAddressId);
      if (!primaryEmail) {
        return res.status(400).json({ error: 'User must have a primary email address' });
      }

      // Create user with Clerk ID as the database ID
      dbUser = await storage.createUser({
        id: clerkUser.id, // Use Clerk user ID as database primary key
        email: primaryEmail.emailAddress,
        companyName: '',
        industry: '',
        companySize: '',
        description: ''
      });
    }

    // Set user context for subsequent middleware/routes (matching existing interface)
    req.user = {
      id: clerkUser.id,
      username: clerkUser.firstName && clerkUser.lastName 
        ? `${clerkUser.firstName} ${clerkUser.lastName}` 
        : clerkUser.firstName || clerkUser.lastName || clerkUser.emailAddresses[0]?.emailAddress || '',
      email: clerkUser.emailAddresses[0]?.emailAddress || '',
      tier: dbUser.tier,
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

// Authorization middleware for social account ownership
export async function authorizeSocialAccountOwner(req: Request, res: Response, next: NextFunction) {
  const { id } = req.params;
  
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const accounts = await storage.getSocialAccounts(req.user.id);
    if (!accounts.find(acc => acc.id === id)) {
      return res.status(403).json({ error: 'Access denied - social account not found' });
    }
    next();
  } catch (error) {
    res.status(500).json({ error: 'Authorization check failed' });
  }
}

// Authorization middleware for post ownership
export async function authorizePostOwner(req: Request, res: Response, next: NextFunction) {
  const { id } = req.params;
  
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const post = await storage.getPost(id);
    if (!post || post.userId !== req.user.id) {
      return res.status(403).json({ error: 'Access denied - post not found' });
    }
    next();
  } catch (error) {
    res.status(500).json({ error: 'Authorization check failed' });
  }
}

// Helper function to get current user from Clerk
export async function getCurrentClerkUser(userId: string) {
  try {
    return await clerk.users.getUser(userId);
  } catch (error) {
    console.error('Error fetching Clerk user:', error);
    return null;
  }
}