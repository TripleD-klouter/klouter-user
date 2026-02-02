import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, integer, boolean, jsonb, unique, uuid, inet, decimal } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Platform type definitions and enums
export const socialPlatformEnum = z.enum(["linkedin", "twitter", "instagram", "facebook", "tiktok", "threads"]);
export const postStatusEnum = z.enum(["draft", "scheduled", "published", "failed"]);
export const billingTierEnum = z.enum(["basic", "premium", "enterprise"]);

// Permission system enums
export const featureCategoryEnum = z.enum(["posting", "analytics", "accounts", "team", "admin", "content", "compliance", "agency"]);
export const auditEventTypeEnum = z.enum(["login", "permission_change", "data_access", "post_create", "user_invite", "role_change", "token_refreshed", "token_refresh_failed", "connector_added", "profile_shared", "profile_unshared"]);
export const contentRequestStatusEnum = z.enum(["pending", "processing", "completed", "failed", "approved", "rejected"]);
export const approvalStatusEnum = z.enum(["pending_approval", "approved", "rejected", "bypassed"]);
export const consentTypeEnum = z.enum(["data_processing", "marketing", "analytics", "cookies"]);
export const quotaTypeEnum = z.enum(["posts_per_month", "social_accounts", "team_members", "api_calls"]);

export type SocialPlatform = z.infer<typeof socialPlatformEnum>;
export type PostStatus = z.infer<typeof postStatusEnum>;
export type BillingTier = z.infer<typeof billingTierEnum>;
export type FeatureCategory = z.infer<typeof featureCategoryEnum>;
export type AuditEventType = z.infer<typeof auditEventTypeEnum>;
export type ContentRequestStatus = z.infer<typeof contentRequestStatusEnum>;
export type ApprovalStatus = z.infer<typeof approvalStatusEnum>;
export type ConsentType = z.infer<typeof consentTypeEnum>;
export type QuotaType = z.infer<typeof quotaTypeEnum>;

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
  clerkOrgId: varchar("clerk_org_id").unique(), // Clerk organization ID
  autoApproveAIPosts: boolean("auto_approve_ai_posts").notNull().default(true), // Auto-approve AI-generated posts
  
  // AI Learning & Privacy Controls
  shareDataForAILearning: boolean("share_data_for_ai_learning").notNull().default(false), // Opt-in for cross-tenant learning (data always anonymized)
  
  // Onboarding tracking
  onboardingCompleted: boolean("onboarding_completed").notNull().default(false), // Track if wizard is complete
  onboardingStep: integer("onboarding_step").notNull().default(0), // Current step in wizard (0-4)
  onboardingData: jsonb("onboarding_data"), // Partial wizard data for recovery
  
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Brand Profiles table - stores brand voice, industries, and topics for content generation
export const brandProfiles = pgTable("brand_profiles", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }).unique(),
  
  // Website and documents
  websiteUrl: text("website_url"),
  brandDocumentUrls: text("brand_document_urls").array(), // URLs from object storage
  
  // Brand voice extracted from Firecrawl or manually entered
  brandVoiceSummary: text("brand_voice_summary"), // 1-2 sentence description
  toneTraits: text("tone_traits").array(), // authoritative, playful, professional, etc.
  brandKeywords: text("brand_keywords").array(), // recurring words/phrases
  brandExamples: text("brand_examples").array(), // example phrases or messaging
  
  // Industries and topics
  industries: text("industries").array(), // SaaS, FinTech, Healthcare, etc.
  topics: text("topics").array(), // AI, automation, digital transformation, etc.
  
  // Additional context
  targetAudience: text("target_audience"), // who they're speaking to
  communicationGoals: text("communication_goals").array(), // awareness, leads, engagement, etc.
  additionalContext: text("additional_context"), // any other relevant info
  
  // Metadata
  firecrawlAnalyzed: boolean("firecrawl_analyzed").default(false), // whether Firecrawl has analyzed the website
  lastAnalyzedAt: timestamp("last_analyzed_at"),
  
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Team Invitations table - tracks pending team invitations via Clerk
export const teamInvitations = pgTable("team_invitations", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  clerkInvitationId: varchar("clerk_invitation_id").notNull().unique(),
  email: varchar("email").notNull(),
  roleKey: varchar("role_key").notNull(),
  status: varchar("status").default("pending"), // pending, accepted, expired, cancelled
  invitedBy: text("invited_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").default(sql`now()`),
  expiresAt: timestamp("expires_at"),
  acceptedAt: timestamp("accepted_at"),
});

// Permission System Tables

// Roles table - Defines user roles with permissions
export const roles = pgTable("roles", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  roleKey: text("role_key").notNull().unique(), // tenant_admin, admin, posting_user, connect_only, viewer
  roleName: text("role_name").notNull(),
  roleDescription: text("role_description"),
  isSystemRole: boolean("is_system_role").notNull().default(false),
  tenantId: varchar("tenant_id").references(() => tenants.id, { onDelete: "cascade" }), // null for system roles
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Features table - Defines granular permissions/features
export const features = pgTable("features", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  featureKey: text("feature_key").notNull().unique(),
  featureName: text("feature_name").notNull(),
  featureDescription: text("feature_description"),
  category: text("category").notNull(), // posting, analytics, accounts, team, admin, content, compliance, agency
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Role Features table - Maps roles to features (many-to-many)
export const roleFeatures = pgTable("role_features", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
  featureId: uuid("feature_id").notNull().references(() => features.id, { onDelete: "cascade" }),
  isGranted: boolean("is_granted").notNull().default(true),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
}, (table) => ({
  uniqueRoleFeature: unique().on(table.roleId, table.featureId),
}));

// Tenant users table - links users to tenants with role-based permissions
export const tenantUsers = pgTable("tenant_users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
  permissionsLastUpdated: timestamp("permissions_last_updated").default(sql`now()`),
  isActive: boolean("is_active").notNull().default(true),
  invitedBy: text("invited_by").references(() => users.id, { onDelete: "set null" }),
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

// Social Accounts table - DEPRECATED: Being replaced by connector/profile architecture
// Kept for migration purposes
export const socialAccounts = pgTable("social_accounts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(),
  accountName: text("account_name").notNull(),
  accountId: text("account_id").notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  expiresAt: timestamp("expires_at"),
  isConnected: boolean("is_connected").notNull().default(true),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// NEW CONNECTOR-BASED ARCHITECTURE

// Social Connectors table - OAuth credentials owned by individual team members
// One connector per user per platform, stores the OAuth tokens
export const socialConnectors = pgTable("social_connectors", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(), // linkedin, twitter, instagram, facebook
  accessToken: text("access_token").notNull(), // encrypted OAuth token
  refreshToken: text("refresh_token"), // encrypted refresh token
  expiresAt: timestamp("expires_at"),
  tokenScopes: text("token_scopes").array(), // OAuth scopes granted
  isActive: boolean("is_active").notNull().default(true),
  lastRefreshedAt: timestamp("last_refreshed_at"),
  metadata: jsonb("metadata"), // platform-specific connector data
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Social Profiles table - Individual profiles/pages discovered from connectors
// Can be personal profiles, company pages, Instagram business accounts, etc.
export const socialProfiles = pgTable("social_profiles", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  connectorId: uuid("connector_id").notNull().references(() => socialConnectors.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(), // linkedin, twitter, instagram, facebook
  accountType: text("account_type").notNull(), // personal, company_page, instagram_business, etc.
  profileId: text("profile_id").notNull(), // platform-specific ID (e.g., LinkedIn URN, Twitter ID)
  profileName: text("profile_name").notNull(),
  profileHandle: text("profile_handle"), // @username or vanity URL
  profileUrl: text("profile_url"),
  avatarUrl: text("avatar_url"),
  followerCount: integer("follower_count"),
  canPost: boolean("can_post").notNull().default(true), // Can the connector post to this profile?
  metadata: jsonb("metadata"), // platform-specific profile data (e.g., organization URN for LinkedIn)
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
}, (table) => ({
  uniquePlatformProfile: unique().on(table.platform, table.profileId),
}));

// Tenant Social Profiles table - Join table for sharing profiles with tenants
// Controls which profiles are available for posting within a tenant
export const tenantSocialProfiles = pgTable("tenant_social_profiles", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  profileId: uuid("profile_id").notNull().references(() => socialProfiles.id, { onDelete: "cascade" }),
  canPost: boolean("can_post").notNull().default(true), // Tenant-level posting permission
  canViewAnalytics: boolean("can_view_analytics").notNull().default(true),
  sharedBy: text("shared_by").references(() => users.id, { onDelete: "set null" }), // Who shared this profile
  sharedAt: timestamp("shared_at").notNull().default(sql`now()`),
  isActive: boolean("is_active").notNull().default(true),
  metadata: jsonb("metadata"), // Additional sharing metadata
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
}, (table) => ({
  uniqueTenantProfile: unique().on(table.tenantId, table.profileId),
}));

// Posts table - One post per profile architecture
export const posts = pgTable("posts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`), // KEEPING EXISTING TYPE
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  mediaUrls: text("media_urls").array(), // array of object storage URLs for images/videos
  
  // CHANGED: Single profile instead of array (nullable during migration)
  profileId: uuid("profile_id").references(() => socialProfiles.id, { onDelete: "cascade" }), // Nullable for legacy posts
  platform: text("platform"), // Derived from profile (nullable for legacy posts)
  batchId: varchar("batch_id"), // Groups posts created together (for multi-account posting)
  
  // Legacy fields - kept for backward compatibility during migration
  platforms: text("platforms").array(), // DEPRECATED: use platform instead
  profileIds: uuid("profile_ids").array(), // DEPRECATED: use profileId instead
  socialAccountIds: varchar("social_account_ids").array(), // DEPRECATED: old architecture
  
  status: text("status").notNull().default("draft"), // draft, scheduled, published, failed
  approvalStatus: text("approval_status").default("approved"), // pending_approval, approved, rejected - for AI-generated posts
  contentRequestId: uuid("content_request_id").references(() => contentRequests.id, { onDelete: "set null" }), // Link to AI generation request
  scheduledFor: timestamp("scheduled_for"),
  publishedAt: timestamp("published_at"),
  engagement: jsonb("engagement"), // likes, shares, comments, views per platform
  postResults: jsonb("post_results"), // platform-specific post IDs and results
  
  // Performance & AI Learning Fields
  performanceScore: decimal("performance_score", { precision: 5, scale: 2 }), // 0-100 calculated performance score
  engagementRate: decimal("engagement_rate", { precision: 8, scale: 6 }), // engagement/impressions ratio
  topicsExtracted: text("topics_extracted").array(), // AI-extracted topics for learning
  industryTag: text("industry_tag"), // Derived from tenant.industry
  contentType: text("content_type"), // question, tip, announcement, story, how-to, etc.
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

// Multi-Tenant Architecture Tables

// Tenant Hierarchy table - Support agency sub-tenants
export const tenantHierarchy = pgTable("tenant_hierarchy", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  parentTenantId: varchar("parent_tenant_id").references(() => tenants.id, { onDelete: "cascade" }),
  childTenantId: varchar("child_tenant_id").references(() => tenants.id, { onDelete: "cascade" }),
  allocatedQuota: integer("allocated_quota").default(0),
  usedQuota: integer("used_quota").default(0),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
}, (table) => ({
  uniqueHierarchy: unique().on(table.parentTenantId, table.childTenantId),
}));

// Subscription Quotas table - Quota management
export const subscriptionQuotas = pgTable("subscription_quotas", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  quotaType: text("quota_type").notNull(), // posts_per_month, social_accounts, team_members, etc.
  allocatedAmount: integer("allocated_amount").default(0),
  usedAmount: integer("used_amount").default(0),
  resetPeriod: text("reset_period").default("monthly"), // daily, weekly, monthly, yearly
  notificationThresholds: integer("notification_thresholds").array().default(sql`ARRAY[75, 90, 100]`),
  lastResetAt: timestamp("last_reset_at").default(sql`now()`),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
}, (table) => ({
  uniqueTenantQuota: unique().on(table.tenantId, table.quotaType),
}));

// Content and Approval System Tables

// Content Requests table - External content integration
export const contentRequests = pgTable("content_requests", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  requestType: text("request_type").notNull().default("single"), // single, batch
  postsCount: integer("posts_count").default(1), // Number of posts to generate (for batch requests)
  criteriaJson: jsonb("criteria_json").notNull(),
  externalServiceId: text("external_service_id"),
  status: text("status").default("pending"), // pending, processing, completed, failed, approved, rejected
  requestedAt: timestamp("requested_at").default(sql`now()`),
  startedAt: timestamp("started_at"), // When n8n started processing
  completedAt: timestamp("completed_at"), // When completed or failed
  generatedAt: timestamp("generated_at"), // Legacy field - kept for backward compatibility
  contentData: jsonb("content_data"), // Store the generated content
  errorMessage: text("error_message"), // Human-readable error message
  errorDetails: jsonb("error_details"), // Detailed error payload from n8n
  batchId: uuid("batch_id"), // Link to generated posts batch
  generatedPostIds: uuid("generated_post_ids").array(), // Array of generated post IDs
  progressDetail: text("progress_detail"), // Optional progress message for UI
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Post Approvals table - Staging table for posts awaiting approval
export const postApprovals = pgTable("post_approvals", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), // Who requested the post
  
  // Post content (staging)
  content: text("content").notNull(),
  mediaUrls: text("media_urls").array(), // URLs from object storage
  
  // Targeting
  profileId: uuid("profile_id").references(() => socialProfiles.id, { onDelete: "cascade" }), // Single profile (legacy)
  profileIds: uuid("profile_ids").array(), // Multiple profiles for cross-posting
  platform: text("platform"), // linkedin, twitter, instagram, facebook
  
  // Scheduling
  scheduledFor: timestamp("scheduled_for"),
  
  // Approval tracking
  approvalStatus: text("approval_status").notNull().default("pending_approval"), // pending_approval, approved, rejected
  contentRequestId: uuid("content_request_id").references(() => contentRequests.id, { onDelete: "set null" }),
  
  // Approval actions
  approverId: text("approver_id").references(() => users.id, { onDelete: "set null" }),
  approvedAt: timestamp("approved_at"),
  rejectionReason: text("rejection_reason"),
  
  // Metadata
  batchId: varchar("batch_id"), // Groups posts created together
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Notifications table - In-app notifications for users
export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(), // batch_scheduled, batch_ready_for_approval, batch_completed, batch_error
  title: text("title").notNull(),
  message: text("message").notNull(),
  metadata: jsonb("metadata"), // Additional data (requestIds, batchId, errorDetails, etc.)
  isRead: boolean("is_read").notNull().default(false),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

// Post Performance Metrics table - Aggregated industry/platform benchmarks for AI learning
export const postPerformanceMetrics = pgTable("post_performance_metrics", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  industry: text("industry").notNull(), // Industry category
  platform: text("platform").notNull(), // linkedin, twitter, instagram, facebook
  topic: text("topic"), // Optional topic filter
  contentType: text("content_type"), // question, tip, announcement, etc.
  avgEngagementRate: decimal("avg_engagement_rate", { precision: 8, scale: 6 }), // Average engagement across posts
  avgImpressions: integer("avg_impressions"), // Average impressions
  avgPerformanceScore: decimal("avg_performance_score", { precision: 5, scale: 2 }), // Average 0-100 score
  sampleSize: integer("sample_size").notNull().default(0), // Number of posts in this aggregate
  topPerformingPatterns: jsonb("top_performing_patterns"), // { "hasQuestion": true, "avgLength": 150 }
  lastUpdated: timestamp("last_updated").notNull().default(sql`now()`),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
}, (table) => ({
  uniqueMetric: unique().on(table.industry, table.platform, table.topic, table.contentType),
}));

// Compliance and Audit System Tables

// Comprehensive Audit Events table
export const auditEvents = pgTable("audit_events", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").references(() => tenants.id, { onDelete: "cascade" }),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  eventType: text("event_type").notNull(), // login, permission_change, data_access, post_create, etc.
  resourceType: text("resource_type"), // user, post, social_account, tenant, etc.
  resourceId: text("resource_id"), // ID of the affected resource
  oldData: jsonb("old_data"), // Previous state (for updates)
  newData: jsonb("new_data"), // New state (for creates/updates)
  metadataJson: jsonb("metadata_json"), // Additional context
  ipAddress: text("ip_address"), // Store as text for IPv4/IPv6 compatibility
  userAgent: text("user_agent"),
  complianceFlags: text("compliance_flags").array(), // Array of compliance-related flags
  sessionId: text("session_id"),
  timestamp: timestamp("timestamp").notNull().default(sql`now()`),
});

// Data Retention Policies table
export const dataRetentionPolicies = pgTable("data_retention_policies", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  dataType: text("data_type").notNull(), // posts, audit_logs, user_data, etc.
  retentionDays: integer("retention_days").notNull(),
  deletionMethod: text("deletion_method").default("soft"), // soft, hard, anonymize
  complianceBasis: text("compliance_basis"), // GDPR, CCPA, business_requirement, etc.
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
}, (table) => ({
  uniqueTenantDataType: unique().on(table.tenantId, table.dataType),
}));

// User Consents table - GDPR/CCPA compliance
export const userConsents = pgTable("user_consents", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  consentType: text("consent_type").notNull(), // data_processing, marketing, analytics, etc.
  grantedAt: timestamp("granted_at"),
  withdrawnAt: timestamp("withdrawn_at"),
  legalBasis: text("legal_basis"), // consent, contract, legitimate_interest, etc.
  consentVersion: text("consent_version"), // Track version of consent terms
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

// Notification Settings table - For quota and compliance alerts
export const notificationSettings = pgTable("notification_settings", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  tenantId: varchar("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  notificationType: text("notification_type").notNull(), // quota_warning, compliance_alert, approval_required, etc.
  isEnabled: boolean("is_enabled").notNull().default(true),
  deliveryMethods: text("delivery_methods").array().default(sql`ARRAY['email']`), // email, in_app, webhook
  thresholdSettings: jsonb("threshold_settings"), // Custom thresholds per notification type
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
}, (table) => ({
  uniqueTenantUserNotification: unique().on(table.tenantId, table.userId, table.notificationType),
}));

// Permission system enums
export const systemRoleEnum = z.enum(["tenant_admin", "admin", "posting_user", "connect_only", "viewer"]);
export type SystemRole = z.infer<typeof systemRoleEnum>;

// Insert schemas for new multi-tenant structure
export const insertTenantSchema = createInsertSchema(tenants).pick({
  name: true,
  domain: true,
  industry: true,
  companySize: true,
  description: true,
});

export const insertTenantUserSchema = createInsertSchema(tenantUsers).pick({
  roleId: true,
  invitedBy: true,
  isActive: true,
}).extend({
  roleId: z.string().uuid(),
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

// NEW: Connector/Profile insert schemas
export const insertSocialConnectorSchema = createInsertSchema(socialConnectors).pick({
  userId: true,
  platform: true,
  accessToken: true,
  refreshToken: true,
  expiresAt: true,
  tokenScopes: true,
  isActive: true,
  lastRefreshedAt: true,
  metadata: true,
}).extend({
  platform: socialPlatformEnum,
});

export const insertSocialProfileSchema = createInsertSchema(socialProfiles).pick({
  connectorId: true,
  platform: true,
  accountType: true,
  profileId: true,
  profileName: true,
  profileHandle: true,
  profileUrl: true,
  avatarUrl: true,
  followerCount: true,
  canPost: true,
  metadata: true,
}).extend({
  platform: socialPlatformEnum,
});

export const insertTenantSocialProfileSchema = createInsertSchema(tenantSocialProfiles).pick({
  tenantId: true,
  profileId: true,
  canPost: true,
  canViewAnalytics: true,
  sharedBy: true,
  isActive: true,
  metadata: true,
});

export const insertPostSchema = createInsertSchema(posts).pick({
  content: true,
  mediaUrls: true,
  profileId: true,
  platform: true,
  batchId: true,
  scheduledFor: true,
  userTimezone: true,
  clientRequestId: true,
}).extend({
  platform: socialPlatformEnum,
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
// Permission system insert schemas
export const insertRoleSchema = createInsertSchema(roles).pick({
  roleKey: true,
  roleName: true,
  roleDescription: true,
  tenantId: true,
}).extend({
  roleKey: systemRoleEnum.optional(),
});

export const insertFeatureSchema = createInsertSchema(features).pick({
  featureKey: true,
  featureName: true,
  featureDescription: true,
  category: true,
}).extend({
  category: featureCategoryEnum,
});

export const insertRoleFeatureSchema = createInsertSchema(roleFeatures).pick({
  roleId: true,
  featureId: true,
  isGranted: true,
});

export const insertContentRequestSchema = createInsertSchema(contentRequests).pick({
  requestType: true,
  postsCount: true,
  criteriaJson: true,
  externalServiceId: true,
  batchId: true,
}).extend({
  requestType: z.enum(["single", "batch"]).default("single"),
  postsCount: z.number().int().min(1).default(1),
  status: contentRequestStatusEnum.optional(),
  batchId: z.string().uuid().optional(),
});

// AI generation request schemas
export const generateSinglePostSchema = z.object({
  topics: z.array(z.string()).default([]),
  tone: z.enum(["professional", "casual", "friendly", "authoritative", "conversational"]).default("professional"),
  targetAudience: z.string().optional(),
  additionalContext: z.string().optional(),
});

export const generateBatchPostsSchema = z.object({
  postsCount: z.union([z.string(), z.number()]).transform(val => 
    typeof val === 'string' ? parseInt(val, 10) : val
  ).pipe(z.number().int().min(1).max(30)),
  timeframe: z.enum(["day", "week", "2weeks", "month"]).default("week"),
  topics: z.array(z.string()).default([]),
  tone: z.enum(["professional", "casual", "friendly", "authoritative", "conversational"]).default("professional"),
  targetAudience: z.string().optional(),
  additionalContext: z.string().optional(),
});

export const insertPostApprovalSchema = createInsertSchema(postApprovals).pick({
  tenantId: true,
  userId: true,
  content: true,
  mediaUrls: true,
  profileId: true,
  profileIds: true,
  platform: true,
  scheduledFor: true,
  contentRequestId: true,
  batchId: true,
}).extend({
  approvalStatus: approvalStatusEnum.optional(),
  profileIds: z.array(z.string().uuid()).optional(),
});

export const insertNotificationSchema = createInsertSchema(notifications).pick({
  type: true,
  title: true,
  message: true,
  metadata: true,
});

export const insertPostPerformanceMetricsSchema = createInsertSchema(postPerformanceMetrics).pick({
  industry: true,
  platform: true,
  topic: true,
  contentType: true,
  avgEngagementRate: true,
  avgImpressions: true,
  avgPerformanceScore: true,
  sampleSize: true,
  topPerformingPatterns: true,
});

export const insertAuditEventSchema = createInsertSchema(auditEvents).pick({
  userId: true,
  eventType: true,
  resourceType: true,
  resourceId: true,
  oldData: true,
  newData: true,
  metadataJson: true,
  ipAddress: true,
  userAgent: true,
  sessionId: true,
}).extend({
  eventType: auditEventTypeEnum,
});

export const insertUserConsentSchema = createInsertSchema(userConsents).pick({
  consentType: true,
  legalBasis: true,
  consentVersion: true,
  ipAddress: true,
  userAgent: true,
}).extend({
  consentType: consentTypeEnum,
});

export const insertSubscriptionQuotaSchema = createInsertSchema(subscriptionQuotas).pick({
  quotaType: true,
  allocatedAmount: true,
  resetPeriod: true,
  notificationThresholds: true,
}).extend({
  quotaType: quotaTypeEnum,
});

export const insertBrandProfileSchema = createInsertSchema(brandProfiles).pick({
  websiteUrl: true,
  brandDocumentUrls: true,
  brandVoiceSummary: true,
  toneTraits: true,
  brandKeywords: true,
  brandExamples: true,
  industries: true,
  topics: true,
  targetAudience: true,
  communicationGoals: true,
  additionalContext: true,
  firecrawlAnalyzed: true,
  lastAnalyzedAt: true,
});

export const updateTenantUserSchema = insertTenantUserSchema.partial();
export const updateUserSchema = insertUserSchema.partial();
export const updateSocialAccountSchema = insertSocialAccountSchema.partial();
export const updateSocialConnectorSchema = insertSocialConnectorSchema.partial();
export const updateSocialProfileSchema = insertSocialProfileSchema.partial();
export const updateTenantSocialProfileSchema = insertTenantSocialProfileSchema.partial();
export const updatePostSchema = insertPostSchema.partial();
export const updateSubscriptionSchema = insertSubscriptionSchema.partial();

// Permission system update schemas
export const updateRoleSchema = insertRoleSchema.partial();
export const updateFeatureSchema = insertFeatureSchema.partial();
export const updateRoleFeatureSchema = insertRoleFeatureSchema.partial();
export const updateContentRequestSchema = insertContentRequestSchema.partial();
export const updatePostApprovalSchema = insertPostApprovalSchema.partial();
export const updateNotificationSchema = insertNotificationSchema.partial();
export const updatePostPerformanceMetricsSchema = insertPostPerformanceMetricsSchema.partial();
export const updateAuditEventSchema = insertAuditEventSchema.partial();
export const updateUserConsentSchema = insertUserConsentSchema.partial();
export const updateSubscriptionQuotaSchema = insertSubscriptionQuotaSchema.partial();
export const updateBrandProfileSchema = insertBrandProfileSchema.partial();

// Types for multi-tenant structure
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

// NEW: Connector/Profile types
export type InsertSocialConnector = z.infer<typeof insertSocialConnectorSchema>;
export type SocialConnector = typeof socialConnectors.$inferSelect;
export type UpdateSocialConnector = z.infer<typeof updateSocialConnectorSchema>;

export type InsertSocialProfile = z.infer<typeof insertSocialProfileSchema>;
export type SocialProfile = typeof socialProfiles.$inferSelect;
export type UpdateSocialProfile = z.infer<typeof updateSocialProfileSchema>;

export type InsertTenantSocialProfile = z.infer<typeof insertTenantSocialProfileSchema>;
export type TenantSocialProfile = typeof tenantSocialProfiles.$inferSelect;
export type UpdateTenantSocialProfile = z.infer<typeof updateTenantSocialProfileSchema>;

export type InsertPost = z.infer<typeof insertPostSchema>;
export type Post = typeof posts.$inferSelect;
export type UpdatePost = z.infer<typeof updatePostSchema>;

export type InsertSubscription = z.infer<typeof insertSubscriptionSchema>;
export type Subscription = typeof subscriptions.$inferSelect;
export type UpdateSubscription = z.infer<typeof updateSubscriptionSchema>;

// Permission System Types
export type InsertRole = z.infer<typeof insertRoleSchema>;
export type Role = typeof roles.$inferSelect;
export type UpdateRole = z.infer<typeof updateRoleSchema>;

export type InsertFeature = z.infer<typeof insertFeatureSchema>;
export type Feature = typeof features.$inferSelect;
export type UpdateFeature = z.infer<typeof updateFeatureSchema>;

export type InsertRoleFeature = z.infer<typeof insertRoleFeatureSchema>;
export type RoleFeature = typeof roleFeatures.$inferSelect;
export type UpdateRoleFeature = z.infer<typeof updateRoleFeatureSchema>;

// Multi-Tenant Architecture Types
export type TenantHierarchy = typeof tenantHierarchy.$inferSelect;
export type SubscriptionQuota = typeof subscriptionQuotas.$inferSelect;
export type InsertSubscriptionQuota = z.infer<typeof insertSubscriptionQuotaSchema>;
export type UpdateSubscriptionQuota = z.infer<typeof updateSubscriptionQuotaSchema>;

// Content and Approval System Types
export type InsertContentRequest = z.infer<typeof insertContentRequestSchema>;
export type ContentRequest = typeof contentRequests.$inferSelect;
export type UpdateContentRequest = z.infer<typeof updateContentRequestSchema>;

export type InsertPostApproval = z.infer<typeof insertPostApprovalSchema>;
export type PostApproval = typeof postApprovals.$inferSelect;
export type UpdatePostApproval = z.infer<typeof updatePostApprovalSchema>;

export type InsertNotification = z.infer<typeof insertNotificationSchema>;
export type Notification = typeof notifications.$inferSelect;
export type UpdateNotification = z.infer<typeof updateNotificationSchema>;

export type InsertPostPerformanceMetrics = z.infer<typeof insertPostPerformanceMetricsSchema>;
export type PostPerformanceMetrics = typeof postPerformanceMetrics.$inferSelect;
export type UpdatePostPerformanceMetrics = z.infer<typeof updatePostPerformanceMetricsSchema>;

// Compliance and Audit System Types
export type InsertAuditEvent = z.infer<typeof insertAuditEventSchema>;
export type AuditEvent = typeof auditEvents.$inferSelect;
export type UpdateAuditEvent = z.infer<typeof updateAuditEventSchema>;

export type DataRetentionPolicy = typeof dataRetentionPolicies.$inferSelect;

export type InsertUserConsent = z.infer<typeof insertUserConsentSchema>;
export type UserConsent = typeof userConsents.$inferSelect;
export type UpdateUserConsent = z.infer<typeof updateUserConsentSchema>;

export type NotificationSetting = typeof notificationSettings.$inferSelect;

export type InsertBrandProfile = z.infer<typeof insertBrandProfileSchema>;
export type BrandProfile = typeof brandProfiles.$inferSelect;
export type UpdateBrandProfile = z.infer<typeof updateBrandProfileSchema>;

// Tier limits configuration (updated for multi-tenant)
export const TIER_LIMITS = {
  basic: {
    linkedin: 1,
    twitter: 1,
    instagram: 1,
    facebook: 1,
    tiktok: 1,
    threads: 1,
    maxPosts: 10,
    teamMembers: 1,
    monthlyPosts: 100,
  },
  premium: {
    linkedin: 5,
    twitter: 5,
    instagram: 3,
    facebook: 3,
    tiktok: 3,
    threads: 3,
    maxPosts: 100,
    teamMembers: 5,
    monthlyPosts: 1000,
  },
  enterprise: {
    linkedin: -1, // unlimited
    twitter: -1,
    instagram: -1,
    facebook: -1,
    tiktok: -1,
    threads: -1,
    maxPosts: -1,
    teamMembers: -1,
    monthlyPosts: -1,
  },
} as const;

// LinkedIn OAuth configuration types
export const linkedinScopeEnum = z.enum(["openid", "profile", "email", "w_member_social"]);
export type LinkedinScope = z.infer<typeof linkedinScopeEnum>;
