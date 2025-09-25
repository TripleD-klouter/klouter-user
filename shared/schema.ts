import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, integer, boolean, jsonb, unique } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Platform type definitions and enums
export const socialPlatformEnum = z.enum(["linkedin", "twitter", "instagram", "facebook"]);
export const postStatusEnum = z.enum(["draft", "scheduled", "published", "failed"]);
export const billingTierEnum = z.enum(["basic", "premium", "enterprise"]);

export type SocialPlatform = z.infer<typeof socialPlatformEnum>;
export type PostStatus = z.infer<typeof postStatusEnum>;
export type BillingTier = z.infer<typeof billingTierEnum>;

// Tenants table - represents organizations/companies (multi-tenant architecture)
export const tenants = pgTable("tenants", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(), // Company/Organization name
  domain: text("domain"), // Company domain for SSO
  industry: text("industry"),
  companySize: text("company_size"),
  description: text("description"),
  tier: text("tier").notNull().default("basic"), // basic, premium, enterprise
  stripeCustomerId: text("stripe_customer_id"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Tenant users table - links users to tenants with roles
export const tenantUsers = pgTable("tenant_users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull().default("member"), // owner, admin, member
  invitedBy: text("invited_by").references(() => users.id),
  invitedAt: timestamp("invited_at"),
  joinedAt: timestamp("joined_at").default(sql`now()`),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
}, (table) => ({
  // FIXED: Add unique constraint for tenant isolation
  uniqueTenantUser: unique().on(table.tenantId, table.userId),
}));

// Users table - stores additional user data beyond Clerk  
export const users = pgTable("users", {
  id: text("id").primaryKey(), // Clerk user ID - KEEPING EXISTING TYPE
  email: text("email").notNull().unique(),
  firstName: text("first_name"),
  lastName: text("last_name"),
  avatarUrl: text("avatar_url"),
  currentTenantId: varchar("current_tenant_id").references(() => tenants.id),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Social Accounts table - now tenant-scoped
export const socialAccounts = pgTable("social_accounts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`), // KEEPING EXISTING TYPE
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(), // linkedin, twitter, instagram, facebook
  accountName: text("account_name").notNull(),
  accountId: text("account_id").notNull(), // platform-specific account ID
  accessToken: text("access_token"), // encrypted OAuth token - for scheduler service
  refreshToken: text("refresh_token"), // encrypted refresh token
  expiresAt: timestamp("expires_at"), // token expiration
  isConnected: boolean("is_connected").notNull().default(true),
  metadata: jsonb("metadata"), // platform-specific data like follower count, profile URL, etc.
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Posts table - now tenant-scoped  
export const posts = pgTable("posts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`), // KEEPING EXISTING TYPE
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  mediaUrls: text("media_urls").array(), // array of object storage URLs for images/videos
  platforms: text("platforms").array().notNull(), // which platforms to post to
  socialAccountIds: varchar("social_account_ids").array(), // specific accounts to post to
  status: text("status").notNull().default("draft"), // draft, scheduled, published, failed
  scheduledFor: timestamp("scheduled_for"),
  publishedAt: timestamp("published_at"),
  engagement: jsonb("engagement"), // likes, shares, comments, views per platform
  postResults: jsonb("post_results"), // platform-specific post IDs and results
  // New scheduler fields
  processingAttempts: integer("processing_attempts").default(0),
  maxAttempts: integer("max_attempts").default(5),
  nextAttemptAt: timestamp("next_attempt_at"),
  processingUntil: timestamp("processing_until"),
  agentId: text("agent_id"),
  lastError: text("last_error"),
  errorType: text("error_type"),
  userTimezone: text("user_timezone").default("UTC"),
  clientRequestId: text("client_request_id"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Billing subscriptions table - now tenant-scoped
export const subscriptions = pgTable("subscriptions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`), // KEEPING EXISTING TYPE
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), // user who manages billing
  stripeSubscriptionId: text("stripe_subscription_id").notNull().unique(),
  tier: text("tier").notNull(), // basic, premium, enterprise
  status: text("status").notNull(), // active, canceled, past_due, etc.
  currentPeriodStart: timestamp("current_period_start").notNull(),
  currentPeriodEnd: timestamp("current_period_end").notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// User role enum for tenant users
export const userRoleEnum = z.enum(["owner", "admin", "member"]);
export type UserRole = z.infer<typeof userRoleEnum>;

// Insert schemas for new multi-tenant structure
export const insertTenantSchema = createInsertSchema(tenants).pick({
  name: true,
  domain: true,
  industry: true,
  companySize: true,
  description: true,
});

export const insertTenantUserSchema = createInsertSchema(tenantUsers).pick({
  role: true,
  invitedBy: true,
}).extend({
  role: userRoleEnum,
});

export const insertUserSchema = createInsertSchema(users).pick({
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  avatarUrl: true,
}).extend({
  id: z.string().optional(), // Make ID optional for insertions
});

export const insertSocialAccountSchema = createInsertSchema(socialAccounts).pick({
  platform: true,
  accountName: true,
  accountId: true,
  accessToken: true,
  refreshToken: true,
  expiresAt: true,
  metadata: true,
}).extend({
  platform: socialPlatformEnum,
});

export const insertPostSchema = createInsertSchema(posts).pick({
  content: true,
  mediaUrls: true,
  platforms: true,
  socialAccountIds: true,
  scheduledFor: true,
  userTimezone: true,
  clientRequestId: true,
}).extend({
  platforms: z.array(socialPlatformEnum),
  scheduledFor: z.union([z.date(), z.string().datetime()]).optional().transform((val) => {
    if (typeof val === 'string') return new Date(val);
    return val;
  }),
});

export const insertSubscriptionSchema = createInsertSchema(subscriptions).pick({
  stripeSubscriptionId: true,
  tier: true,
  status: true,
  currentPeriodStart: true,
  currentPeriodEnd: true,
});

// Update schemas for partial updates
export const updateTenantSchema = insertTenantSchema.partial();
export const updateTenantUserSchema = insertTenantUserSchema.partial();
export const updateUserSchema = insertUserSchema.partial();
export const updateSocialAccountSchema = insertSocialAccountSchema.partial();
export const updatePostSchema = insertPostSchema.partial();
export const updateSubscriptionSchema = insertSubscriptionSchema.partial();

// Types for new multi-tenant structure
export type InsertTenant = z.infer<typeof insertTenantSchema>;
export type Tenant = typeof tenants.$inferSelect;
export type UpdateTenant = z.infer<typeof updateTenantSchema>;

export type InsertTenantUser = z.infer<typeof insertTenantUserSchema>;
export type TenantUser = typeof tenantUsers.$inferSelect;
export type UpdateTenantUser = z.infer<typeof updateTenantUserSchema>;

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

// Tier limits configuration (updated for multi-tenant)
export const TIER_LIMITS = {
  basic: {
    linkedin: 1,
    twitter: 1,
    instagram: 1,
    facebook: 1,
    maxPosts: 10,
    teamMembers: 1,
    monthlyPosts: 100,
  },
  premium: {
    linkedin: 5,
    twitter: 5,
    instagram: 3,
    facebook: 3,
    maxPosts: 100,
    teamMembers: 5,
    monthlyPosts: 1000,
  },
  enterprise: {
    linkedin: -1, // unlimited
    twitter: -1,
    instagram: -1,
    facebook: -1,
    maxPosts: -1,
    teamMembers: -1,
    monthlyPosts: -1,
  },
} as const;

// LinkedIn OAuth configuration types
export const linkedinScopeEnum = z.enum(["openid", "profile", "email", "w_member_social"]);
export type LinkedinScope = z.infer<typeof linkedinScopeEnum>;
