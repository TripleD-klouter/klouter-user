import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, integer, boolean, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Platform type definitions and enums
export const socialPlatformEnum = z.enum(["linkedin", "twitter", "instagram", "facebook"]);
export const postStatusEnum = z.enum(["draft", "scheduled", "published", "failed"]);
export const billingTierEnum = z.enum(["basic", "premium", "enterprise"]);

export type SocialPlatform = z.infer<typeof socialPlatformEnum>;
export type PostStatus = z.infer<typeof postStatusEnum>;
export type BillingTier = z.infer<typeof billingTierEnum>;

// Users table
export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
  email: text("email").notNull().unique(),
  companyName: text("company_name"),
  industry: text("industry"),
  companySize: text("company_size"),
  description: text("description"),
  tier: text("tier").notNull().default("basic"), // basic, premium, enterprise
  stripeCustomerId: text("stripe_customer_id"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Social Accounts table
export const socialAccounts = pgTable("social_accounts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(), // linkedin, twitter, instagram, facebook
  accountName: text("account_name").notNull(),
  accountId: text("account_id").notNull(), // platform-specific account ID
  accessToken: text("access_token"), // encrypted OAuth token
  refreshToken: text("refresh_token"), // encrypted refresh token
  isConnected: boolean("is_connected").notNull().default(true),
  metadata: jsonb("metadata"), // platform-specific data like follower count, etc.
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Posts table
export const posts = pgTable("posts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  mediaUrls: text("media_urls").array(), // array of image/video URLs
  platforms: text("platforms").array().notNull(), // which platforms to post to
  status: text("status").notNull().default("draft"), // draft, scheduled, published, failed
  scheduledFor: timestamp("scheduled_for"),
  publishedAt: timestamp("published_at"),
  engagement: jsonb("engagement"), // likes, shares, comments, views per platform
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Billing subscriptions table
export const subscriptions = pgTable("subscriptions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  stripeSubscriptionId: text("stripe_subscription_id").notNull().unique(),
  tier: text("tier").notNull(), // basic, premium, enterprise
  status: text("status").notNull(), // active, canceled, past_due, etc.
  currentPeriodStart: timestamp("current_period_start").notNull(),
  currentPeriodEnd: timestamp("current_period_end").notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Insert schemas
export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
  email: true,
  companyName: true,
  industry: true,
  companySize: true,
  description: true,
});

export const insertSocialAccountSchema = createInsertSchema(socialAccounts).pick({
  platform: true,
  accountName: true,
  accountId: true,
  accessToken: true,
  refreshToken: true,
  metadata: true,
}).extend({
  platform: socialPlatformEnum,
});

export const insertPostSchema = createInsertSchema(posts).pick({
  content: true,
  mediaUrls: true,
  platforms: true,
  scheduledFor: true,
}).extend({
  platforms: z.array(socialPlatformEnum),
});

export const insertSubscriptionSchema = createInsertSchema(subscriptions).pick({
  stripeSubscriptionId: true,
  tier: true,
  status: true,
  currentPeriodStart: true,
  currentPeriodEnd: true,
});

// Update schemas for partial updates
export const updateUserSchema = insertUserSchema.partial();
export const updateSocialAccountSchema = insertSocialAccountSchema.partial();
export const updatePostSchema = insertPostSchema.partial();
export const updateSubscriptionSchema = insertSubscriptionSchema.partial();

// Types
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type UpdateUser = z.infer<typeof updateUserSchema>;

export type InsertSocialAccount = z.infer<typeof insertSocialAccountSchema>;
export type SocialAccount = typeof socialAccounts.$inferSelect;
export type UpdateSocialAccount = z.infer<typeof updateSocialAccountSchema>;

export type InsertPost = z.infer<typeof insertPostSchema>;
export type Post = typeof posts.$inferSelect;
export type UpdatePost = z.infer<typeof updatePostSchema>;

export type InsertSubscription = z.infer<typeof insertSubscriptionSchema>;
export type Subscription = typeof subscriptions.$inferSelect;
export type UpdateSubscription = z.infer<typeof updateSubscriptionSchema>;

// Tier limits configuration
export const TIER_LIMITS = {
  basic: {
    linkedin: 1,
    twitter: 1,
    instagram: 1,
    facebook: 1,
    maxPosts: 10,
    teamMembers: 1,
  },
  premium: {
    linkedin: 5,
    twitter: 5,
    instagram: 3,
    facebook: 3,
    maxPosts: 100,
    teamMembers: 5,
  },
  enterprise: {
    linkedin: -1, // unlimited
    twitter: -1,
    instagram: -1,
    facebook: -1,
    maxPosts: -1,
    teamMembers: -1,
  },
} as const;
