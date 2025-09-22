import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import type { Request, Response, NextFunction } from 'express';
import { storage } from './storage';

if (!process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET environment variable is required for JWT authentication');
}
const JWT_SECRET = process.env.SESSION_SECRET;
const SALT_ROUNDS = 10;

// Extend Request type to include user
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

// Hash password utility
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

// Verify password utility
export async function verifyPassword(password: string, hashedPassword: string): Promise<boolean> {
  return bcrypt.compare(password, hashedPassword);
}

// Generate JWT token
export function generateToken(user: { id: string; username: string; email: string; tier: string }): string {
  return jwt.sign(user, JWT_SECRET, { expiresIn: '7d' });
}

// Verify JWT token
export function verifyToken(token: string): any {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (error) {
    return null;
  }
}

// Authentication middleware
export async function authenticateToken(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  const decoded = verifyToken(token);
  if (!decoded) {
    return res.status(403).json({ error: 'Invalid or expired token' });
  }

  // Verify user still exists and get fresh data
  const user = await storage.getUser(decoded.id);
  if (!user) {
    return res.status(403).json({ error: 'User no longer exists' });
  }

  req.user = {
    id: user.id,
    username: user.username,
    email: user.email,
    tier: user.tier,
  };

  next();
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