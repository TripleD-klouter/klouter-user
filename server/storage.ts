import { 
  users, 
  socialAccounts, 
  posts, 
  subscriptions,
  type User, 
  type InsertUser,
  type SocialAccount,
  type InsertSocialAccount,
  type Post,
  type InsertPost,
  type Subscription,
  type InsertSubscription,
  type SocialPlatform,
  type BillingTier
} from "@shared/schema";
import { db } from "./db";
import { eq, and, desc } from "drizzle-orm";

// Storage interface for all database operations
export interface IStorage {
  // User operations
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: string, updates: Partial<User>): Promise<User | undefined>;

  // Social account operations
  getSocialAccounts(tenantId: string, userId?: string): Promise<SocialAccount[]>;
  getSocialAccountsByPlatform(tenantId: string, platform: SocialPlatform, userId?: string): Promise<SocialAccount[]>;
  createSocialAccount(account: InsertSocialAccount & { tenantId: string; userId: string }): Promise<SocialAccount>;
  updateSocialAccount(id: string, updates: Partial<SocialAccount>): Promise<SocialAccount | undefined>;
  deleteSocialAccount(id: string): Promise<boolean>;

  // Post operations
  getPosts(tenantId: string, userId?: string): Promise<Post[]>;
  getPost(id: string): Promise<Post | undefined>;
  getScheduledPosts(tenantId: string, userId?: string): Promise<Post[]>;
  createPost(post: InsertPost & { tenantId: string; userId: string }): Promise<Post>;
  updatePost(id: string, updates: Partial<Post>): Promise<Post | undefined>;
  deletePost(id: string): Promise<boolean>;

  // Subscription operations
  getSubscription(tenantId: string): Promise<Subscription | undefined>;
  createSubscription(subscription: InsertSubscription & { tenantId: string; userId: string }): Promise<Subscription>;
  updateSubscription(id: string, updates: Partial<Subscription>): Promise<Subscription | undefined>;
}

export class DatabaseStorage implements IStorage {
  // User operations
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user || undefined;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    // This method is deprecated as we don't use usernames with Clerk
    return undefined;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user || undefined;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    // Ensure ID is provided for user creation
    const userWithId = {
      ...insertUser,
      id: insertUser.id || "" // ID should be provided by Clerk
    };
    
    const [user] = await db
      .insert(users)
      .values(userWithId)
      .returning();
    return user;
  }

  async updateUser(id: string, updates: Partial<User>): Promise<User | undefined> {
    const [user] = await db
      .update(users)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    return user || undefined;
  }

  // Social account operations
  async getSocialAccounts(tenantId: string, userId?: string): Promise<SocialAccount[]> {
    const conditions = [eq(socialAccounts.tenantId, tenantId)];
    if (userId) {
      conditions.push(eq(socialAccounts.userId, userId));
    }
    return await db
      .select()
      .from(socialAccounts)
      .where(and(...conditions))
      .orderBy(desc(socialAccounts.createdAt));
  }

  async getSocialAccountsByPlatform(tenantId: string, platform: SocialPlatform, userId?: string): Promise<SocialAccount[]> {
    const conditions = [
      eq(socialAccounts.tenantId, tenantId),
      eq(socialAccounts.platform, platform)
    ];
    if (userId) {
      conditions.push(eq(socialAccounts.userId, userId));
    }
    return await db
      .select()
      .from(socialAccounts)
      .where(and(...conditions))
      .orderBy(desc(socialAccounts.createdAt));
  }

  async createSocialAccount(account: InsertSocialAccount & { tenantId: string; userId: string }): Promise<SocialAccount> {
    const [newAccount] = await db
      .insert(socialAccounts)
      .values(account)
      .returning();
    return newAccount;
  }

  async updateSocialAccount(id: string, updates: Partial<SocialAccount>): Promise<SocialAccount | undefined> {
    const [account] = await db
      .update(socialAccounts)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(socialAccounts.id, id))
      .returning();
    return account || undefined;
  }

  async deleteSocialAccount(id: string): Promise<boolean> {
    const result = await db
      .delete(socialAccounts)
      .where(eq(socialAccounts.id, id))
      .returning({ id: socialAccounts.id });
    return result.length > 0;
  }

  // Post operations
  async getPosts(tenantId: string, userId?: string): Promise<Post[]> {
    const conditions = [eq(posts.tenantId, tenantId)];
    if (userId) {
      conditions.push(eq(posts.userId, userId));
    }
    return await db
      .select()
      .from(posts)
      .where(and(...conditions))
      .orderBy(desc(posts.createdAt));
  }

  async getPost(id: string): Promise<Post | undefined> {
    const [post] = await db.select().from(posts).where(eq(posts.id, id));
    return post || undefined;
  }

  async getScheduledPosts(tenantId: string, userId?: string): Promise<Post[]> {
    const conditions = [
      eq(posts.tenantId, tenantId),
      eq(posts.status, "scheduled")
    ];
    if (userId) {
      conditions.push(eq(posts.userId, userId));
    }
    return await db
      .select()
      .from(posts)
      .where(and(...conditions))
      .orderBy(posts.scheduledFor);
  }

  async createPost(post: InsertPost & { tenantId: string; userId: string }): Promise<Post> {
    const [newPost] = await db
      .insert(posts)
      .values(post)
      .returning();
    return newPost;
  }

  async updatePost(id: string, updates: Partial<Post>): Promise<Post | undefined> {
    const [post] = await db
      .update(posts)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(posts.id, id))
      .returning();
    return post || undefined;
  }

  async deletePost(id: string): Promise<boolean> {
    const result = await db
      .delete(posts)
      .where(eq(posts.id, id))
      .returning({ id: posts.id });
    return result.length > 0;
  }

  // Subscription operations
  async getSubscription(tenantId: string): Promise<Subscription | undefined> {
    const [subscription] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.tenantId, tenantId));
    return subscription || undefined;
  }

  async createSubscription(subscription: InsertSubscription & { tenantId: string; userId: string }): Promise<Subscription> {
    const [newSubscription] = await db
      .insert(subscriptions)
      .values(subscription)
      .returning();
    return newSubscription;
  }

  async updateSubscription(id: string, updates: Partial<Subscription>): Promise<Subscription | undefined> {
    const [subscription] = await db
      .update(subscriptions)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(subscriptions.id, id))
      .returning();
    return subscription || undefined;
  }
}

export const storage = new DatabaseStorage();
