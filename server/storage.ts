import { 
  users, 
  socialAccounts, 
  posts, 
  subscriptions,
  tenantUsers,
  roles,
  features,
  roleFeatures,
  auditEvents,
  contentRequests,
  postApprovals,
  subscriptionQuotas,
  userConsents,
  socialConnectors,
  socialProfiles,
  tenantSocialProfiles,
  brandProfiles,
  notifications,
  type User, 
  type InsertUser,
  type SocialAccount,
  type InsertSocialAccount,
  type Post,
  type InsertPost,
  type Subscription,
  type InsertSubscription,
  type TenantUser,
  type InsertTenantUser,
  type Role,
  type InsertRole,
  type Feature,
  type InsertFeature,
  type RoleFeature,
  type InsertAuditEvent,
  type AuditEvent,
  type ContentRequest,
  type InsertContentRequest,
  type PostApproval,
  type InsertPostApproval,
  type SubscriptionQuota,
  type InsertSubscriptionQuota,
  type UserConsent,
  type InsertUserConsent,
  type SocialConnector,
  type InsertSocialConnector,
  type SocialProfile,
  type InsertSocialProfile,
  type TenantSocialProfile,
  type InsertTenantSocialProfile,
  type BrandProfile,
  type InsertBrandProfile,
  type Notification,
  type InsertNotification,
  type SocialPlatform,
  type BillingTier
} from "@shared/schema";
import { db } from "./db";
import { eq, and, desc, inArray, sql } from "drizzle-orm";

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

  // Permission System Operations
  
  // Tenant User operations
  getTenantUser(tenantId: string, userId: string): Promise<TenantUser | undefined>;
  getTenantUsers(tenantId: string): Promise<TenantUser[]>;
  createTenantUser(tenantUser: InsertTenantUser & { tenantId: string; userId: string }): Promise<TenantUser>;
  updateTenantUser(id: string, updates: Partial<TenantUser>): Promise<TenantUser | undefined>;
  deleteTenantUser(id: string): Promise<boolean>;
  
  // Role operations
  getRoles(tenantId?: string): Promise<Role[]>;
  getRole(id: string): Promise<Role | undefined>;
  getRoleByKey(roleKey: string, tenantId?: string): Promise<Role | undefined>;
  createRole(role: InsertRole): Promise<Role>;
  updateRole(id: string, updates: Partial<Role>): Promise<Role | undefined>;
  
  // Feature operations
  getFeatures(): Promise<Feature[]>;
  getFeature(id: string): Promise<Feature | undefined>;
  getFeatureByKey(featureKey: string): Promise<Feature | undefined>;
  
  // Role-Feature operations
  getRoleFeatures(roleId: string): Promise<RoleFeature[]>;
  getUserPermissions(tenantId: string, userId: string): Promise<string[]>;
  hasPermission(tenantId: string, userId: string, featureKey: string): Promise<boolean>;
  
  // Audit operations
  createAuditEvent(event: InsertAuditEvent & { tenantId: string }): Promise<AuditEvent>;
  getAuditEvents(tenantId: string, filters?: { eventType?: string; userId?: string; limit?: number }): Promise<AuditEvent[]>;
  
  // Content and Approval operations
  createContentRequest(request: InsertContentRequest & { tenantId: string; userId: string }): Promise<ContentRequest>;
  getContentRequests(tenantId: string, userId?: string): Promise<ContentRequest[]>;
  updateContentRequest(id: string, updates: Partial<ContentRequest>): Promise<ContentRequest | undefined>;
  
  createPostApproval(approval: InsertPostApproval): Promise<PostApproval>;
  getPostApprovals(tenantId: string, status?: string): Promise<PostApproval[]>;
  updatePostApproval(id: string, updates: Partial<PostApproval>): Promise<PostApproval | undefined>;
  
  // Quota operations
  getSubscriptionQuotas(tenantId: string): Promise<SubscriptionQuota[]>;
  getSubscriptionQuota(tenantId: string, quotaType: string): Promise<SubscriptionQuota | undefined>;
  createSubscriptionQuota(quota: InsertSubscriptionQuota & { tenantId: string }): Promise<SubscriptionQuota>;
  updateSubscriptionQuota(id: string, updates: Partial<SubscriptionQuota>): Promise<SubscriptionQuota | undefined>;
  
  // Consent operations
  getUserConsents(userId: string, tenantId: string): Promise<UserConsent[]>;
  createUserConsent(consent: InsertUserConsent & { userId: string; tenantId: string }): Promise<UserConsent>;
  updateUserConsent(id: string, updates: Partial<UserConsent>): Promise<UserConsent | undefined>;

  // Connector operations
  getConnector(id: string): Promise<SocialConnector | undefined>;
  getConnectorsByUser(userId: string): Promise<SocialConnector[]>;
  getConnectorByUserAndPlatform(userId: string, platform: string): Promise<SocialConnector | undefined>;
  getConnectorsNeedingRefresh(hoursBeforeExpiry: number): Promise<SocialConnector[]>;
  createConnector(connector: InsertSocialConnector & { userId: string }): Promise<SocialConnector>;
  updateConnector(id: string, updates: Partial<SocialConnector>): Promise<SocialConnector | undefined>;
  updateConnectorTokens(id: string, accessToken: string, refreshToken: string | undefined, expiresAt: Date): Promise<SocialConnector | undefined>;
  deleteConnector(id: string): Promise<boolean>;

  // Profile operations
  getProfile(id: string): Promise<SocialProfile | undefined>;
  getProfilesByConnector(connectorId: string): Promise<SocialProfile[]>;
  getProfileByPlatformAndProfileId(platform: string, profileId: string): Promise<SocialProfile | undefined>;
  createProfile(profile: InsertSocialProfile & { connectorId: string }): Promise<SocialProfile>;
  updateProfile(id: string, updates: Partial<SocialProfile>): Promise<SocialProfile | undefined>;
  deleteProfile(id: string): Promise<boolean>;

  // Tenant profile sharing operations
  getSharedProfiles(tenantId: string): Promise<TenantSocialProfile[]>;
  getSharedProfile(tenantId: string, profileId: string): Promise<TenantSocialProfile | undefined>;
  shareProfileWithTenant(share: InsertTenantSocialProfile & { isActive?: boolean }): Promise<TenantSocialProfile>;
  updateSharedProfile(id: string, updates: Partial<TenantSocialProfile>): Promise<TenantSocialProfile | undefined>;
  unshareProfile(id: string): Promise<boolean>;

  // Brand Profile operations
  getBrandProfile(tenantId: string): Promise<BrandProfile | undefined>;
  createBrandProfile(profile: InsertBrandProfile & { tenantId: string }): Promise<BrandProfile>;
  updateBrandProfile(tenantId: string, updates: Partial<BrandProfile>): Promise<BrandProfile | undefined>;

  // Notification operations
  getNotifications(tenantId: string, userId: string, unreadOnly?: boolean): Promise<Notification[]>;
  createNotification(notification: InsertNotification & { tenantId: string; userId: string }): Promise<Notification>;
  markNotificationAsRead(id: string): Promise<Notification | undefined>;
  deleteNotification(id: string): Promise<boolean>;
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

  // Permission System Operations
  
  // Tenant User operations
  async getTenantUser(tenantId: string, userId: string): Promise<TenantUser | undefined> {
    const [tenantUser] = await db
      .select()
      .from(tenantUsers)
      .where(and(
        eq(tenantUsers.tenantId, tenantId),
        eq(tenantUsers.userId, userId)
      ));
    return tenantUser || undefined;
  }

  async getTenantUsers(tenantId: string): Promise<TenantUser[]> {
    return await db
      .select()
      .from(tenantUsers)
      .where(eq(tenantUsers.tenantId, tenantId))
      .orderBy(desc(tenantUsers.createdAt));
  }

  async createTenantUser(tenantUser: InsertTenantUser & { tenantId: string; userId: string }): Promise<TenantUser> {
    const [newTenantUser] = await db
      .insert(tenantUsers)
      .values(tenantUser)
      .returning();
    return newTenantUser;
  }

  async updateTenantUser(id: string, updates: Partial<TenantUser>): Promise<TenantUser | undefined> {
    const [tenantUser] = await db
      .update(tenantUsers)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(tenantUsers.id, id))
      .returning();
    return tenantUser || undefined;
  }

  async deleteTenantUser(id: string): Promise<boolean> {
    const result = await db
      .delete(tenantUsers)
      .where(eq(tenantUsers.id, id))
      .returning({ id: tenantUsers.id });
    return result.length > 0;
  }

  // Role operations
  async getRoles(tenantId?: string): Promise<Role[]> {
    const conditions = tenantId 
      ? [eq(roles.tenantId, tenantId)]
      : [eq(roles.isSystemRole, true)];
    
    return await db
      .select()
      .from(roles)
      .where(and(...conditions, eq(roles.isActive, true)))
      .orderBy(roles.roleName);
  }

  async getRole(id: string): Promise<Role | undefined> {
    const [role] = await db.select().from(roles).where(eq(roles.id, id));
    return role || undefined;
  }

  async getRoleByKey(roleKey: string, tenantId?: string): Promise<Role | undefined> {
    const conditions = [eq(roles.roleKey, roleKey)];
    if (tenantId) {
      conditions.push(eq(roles.tenantId, tenantId));
    } else {
      conditions.push(eq(roles.isSystemRole, true));
    }
    
    const [role] = await db
      .select()
      .from(roles)
      .where(and(...conditions));
    return role || undefined;
  }

  async createRole(role: InsertRole): Promise<Role> {
    const [newRole] = await db
      .insert(roles)
      .values({
        roleKey: role.roleKey!,
        roleName: role.roleName,
        roleDescription: role.roleDescription || null,
        tenantId: role.tenantId || null,
      })
      .returning();
    return newRole;
  }

  async updateRole(id: string, updates: Partial<Role>): Promise<Role | undefined> {
    const [role] = await db
      .update(roles)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(roles.id, id))
      .returning();
    return role || undefined;
  }

  // Feature operations
  async getFeatures(): Promise<Feature[]> {
    return await db
      .select()
      .from(features)
      .where(eq(features.isActive, true))
      .orderBy(features.category, features.featureName);
  }

  async getFeature(id: string): Promise<Feature | undefined> {
    const [feature] = await db.select().from(features).where(eq(features.id, id));
    return feature || undefined;
  }

  async getFeatureByKey(featureKey: string): Promise<Feature | undefined> {
    const [feature] = await db
      .select()
      .from(features)
      .where(eq(features.featureKey, featureKey));
    return feature || undefined;
  }

  // Role-Feature operations
  async getRoleFeatures(roleId: string): Promise<RoleFeature[]> {
    return await db
      .select()
      .from(roleFeatures)
      .where(and(
        eq(roleFeatures.roleId, roleId),
        eq(roleFeatures.isGranted, true)
      ));
  }

  async getUserPermissions(tenantId: string, userId: string): Promise<string[]> {
    // Get user's role and return their granted feature keys
    const result = await db
      .select({
        featureKey: features.featureKey
      })
      .from(tenantUsers)
      .innerJoin(roles, eq(tenantUsers.roleId, roles.id))
      .innerJoin(roleFeatures, eq(roles.id, roleFeatures.roleId))
      .innerJoin(features, eq(roleFeatures.featureId, features.id))
      .where(and(
        eq(tenantUsers.tenantId, tenantId),
        eq(tenantUsers.userId, userId),
        eq(tenantUsers.isActive, true),
        eq(roleFeatures.isGranted, true),
        eq(features.isActive, true)
      ));
    
    return result.map(r => r.featureKey);
  }

  async hasPermission(tenantId: string, userId: string, featureKey: string): Promise<boolean> {
    const permissions = await this.getUserPermissions(tenantId, userId);
    return permissions.includes(featureKey);
  }

  // Audit operations
  async createAuditEvent(event: InsertAuditEvent & { tenantId: string }): Promise<AuditEvent> {
    const [newEvent] = await db
      .insert(auditEvents)
      .values(event)
      .returning();
    return newEvent;
  }

  async getAuditEvents(tenantId: string, filters?: { eventType?: string; userId?: string; limit?: number }): Promise<AuditEvent[]> {
    const conditions = [eq(auditEvents.tenantId, tenantId)];
    
    if (filters?.eventType) {
      conditions.push(eq(auditEvents.eventType, filters.eventType));
    }
    if (filters?.userId) {
      conditions.push(eq(auditEvents.userId, filters.userId));
    }
    
    const query = db
      .select()
      .from(auditEvents)
      .where(and(...conditions))
      .orderBy(desc(auditEvents.timestamp));
    
    if (filters?.limit) {
      return await query.limit(filters.limit);
    }
    
    return await query;
  }

  // Content and Approval operations
  async createContentRequest(request: InsertContentRequest & { tenantId: string; userId: string }): Promise<ContentRequest> {
    const [newRequest] = await db
      .insert(contentRequests)
      .values(request)
      .returning();
    return newRequest;
  }

  async getContentRequests(tenantId: string, userId?: string): Promise<ContentRequest[]> {
    const conditions = [eq(contentRequests.tenantId, tenantId)];
    if (userId) {
      conditions.push(eq(contentRequests.userId, userId));
    }
    
    return await db
      .select()
      .from(contentRequests)
      .where(and(...conditions))
      .orderBy(desc(contentRequests.createdAt));
  }

  async updateContentRequest(id: string, updates: Partial<ContentRequest>): Promise<ContentRequest | undefined> {
    const [request] = await db
      .update(contentRequests)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(contentRequests.id, id))
      .returning();
    return request || undefined;
  }

  async createPostApproval(approval: InsertPostApproval): Promise<PostApproval> {
    const [newApproval] = await db
      .insert(postApprovals)
      .values(approval)
      .returning();
    return newApproval;
  }

  async getPostApprovals(tenantId: string, status?: string): Promise<PostApproval[]> {
    const conditions = [eq(postApprovals.tenantId, tenantId)];
    if (status) {
      conditions.push(eq(postApprovals.approvalStatus, status));
    }
    
    return await db
      .select()
      .from(postApprovals)
      .where(and(...conditions))
      .orderBy(desc(postApprovals.createdAt));
  }

  async updatePostApproval(id: string, updates: Partial<PostApproval>): Promise<PostApproval | undefined> {
    const [approval] = await db
      .update(postApprovals)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(postApprovals.id, id))
      .returning();
    return approval || undefined;
  }

  // Quota operations
  async getSubscriptionQuotas(tenantId: string): Promise<SubscriptionQuota[]> {
    return await db
      .select()
      .from(subscriptionQuotas)
      .where(eq(subscriptionQuotas.tenantId, tenantId))
      .orderBy(subscriptionQuotas.quotaType);
  }

  async getSubscriptionQuota(tenantId: string, quotaType: string): Promise<SubscriptionQuota | undefined> {
    const [quota] = await db
      .select()
      .from(subscriptionQuotas)
      .where(and(
        eq(subscriptionQuotas.tenantId, tenantId),
        eq(subscriptionQuotas.quotaType, quotaType)
      ));
    return quota || undefined;
  }

  async createSubscriptionQuota(quota: InsertSubscriptionQuota & { tenantId: string }): Promise<SubscriptionQuota> {
    const [newQuota] = await db
      .insert(subscriptionQuotas)
      .values(quota)
      .returning();
    return newQuota;
  }

  async updateSubscriptionQuota(id: string, updates: Partial<SubscriptionQuota>): Promise<SubscriptionQuota | undefined> {
    const [quota] = await db
      .update(subscriptionQuotas)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(subscriptionQuotas.id, id))
      .returning();
    return quota || undefined;
  }

  // Consent operations
  async getUserConsents(userId: string, tenantId: string): Promise<UserConsent[]> {
    return await db
      .select()
      .from(userConsents)
      .where(and(
        eq(userConsents.userId, userId),
        eq(userConsents.tenantId, tenantId)
      ))
      .orderBy(desc(userConsents.createdAt));
  }

  async createUserConsent(consent: InsertUserConsent & { userId: string; tenantId: string }): Promise<UserConsent> {
    const [newConsent] = await db
      .insert(userConsents)
      .values(consent)
      .returning();
    return newConsent;
  }

  async updateUserConsent(id: string, updates: Partial<UserConsent>): Promise<UserConsent | undefined> {
    const [consent] = await db
      .update(userConsents)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(userConsents.id, id))
      .returning();
    return consent || undefined;
  }

  // Connector operations
  async getConnector(id: string): Promise<SocialConnector | undefined> {
    const [connector] = await db
      .select()
      .from(socialConnectors)
      .where(eq(socialConnectors.id, id));
    return connector || undefined;
  }

  async getConnectorsByUser(userId: string): Promise<SocialConnector[]> {
    return await db
      .select()
      .from(socialConnectors)
      .where(eq(socialConnectors.userId, userId))
      .orderBy(desc(socialConnectors.createdAt));
  }

  async getConnectorByUserAndPlatform(userId: string, platform: string): Promise<SocialConnector | undefined> {
    const [connector] = await db
      .select()
      .from(socialConnectors)
      .where(and(
        eq(socialConnectors.userId, userId),
        eq(socialConnectors.platform, platform)
      ));
    return connector || undefined;
  }

  async getConnectorsNeedingRefresh(hoursBeforeExpiry: number): Promise<SocialConnector[]> {
    const thresholdDate = new Date();
    thresholdDate.setHours(thresholdDate.getHours() + hoursBeforeExpiry);
    
    const connectors = await db
      .select()
      .from(socialConnectors)
      .where(and(
        eq(socialConnectors.isActive, true),
        sql`${socialConnectors.expiresAt} IS NOT NULL AND ${socialConnectors.expiresAt} < ${thresholdDate.toISOString()}::timestamp`,
        sql`${socialConnectors.refreshToken} IS NOT NULL`,
        // Exclude migrated placeholders (hadToken: false means no real token to refresh)
        // Use COALESCE to treat NULL as true (non-migrated connectors should be included)
        sql`COALESCE((${socialConnectors.metadata}->>'hadToken')::boolean, true) = true`
      ));
    
    return connectors;
  }

  async createConnector(connector: InsertSocialConnector): Promise<SocialConnector> {
    const [newConnector] = await db
      .insert(socialConnectors)
      .values(connector)
      .returning();
    return newConnector;
  }

  async updateConnector(id: string, updates: Partial<SocialConnector>): Promise<SocialConnector | undefined> {
    const [connector] = await db
      .update(socialConnectors)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(socialConnectors.id, id))
      .returning();
    return connector || undefined;
  }

  async updateConnectorTokens(id: string, accessToken: string, refreshToken: string | undefined, expiresAt: Date): Promise<SocialConnector | undefined> {
    const updates: Partial<SocialConnector> = {
      accessToken,
      expiresAt,
      lastRefreshedAt: new Date(),
      updatedAt: new Date(),
    };
    
    if (refreshToken) {
      updates.refreshToken = refreshToken;
    }
    
    const [connector] = await db
      .update(socialConnectors)
      .set(updates)
      .where(eq(socialConnectors.id, id))
      .returning();
    return connector || undefined;
  }

  async deleteConnector(id: string): Promise<boolean> {
    const result = await db
      .delete(socialConnectors)
      .where(eq(socialConnectors.id, id))
      .returning();
    return result.length > 0;
  }

  // Profile operations
  async getProfile(id: string): Promise<SocialProfile | undefined> {
    const [profile] = await db
      .select()
      .from(socialProfiles)
      .where(eq(socialProfiles.id, id));
    return profile || undefined;
  }

  async getProfilesByConnector(connectorId: string): Promise<SocialProfile[]> {
    return await db
      .select()
      .from(socialProfiles)
      .where(eq(socialProfiles.connectorId, connectorId))
      .orderBy(socialProfiles.profileName);
  }

  async getProfileByPlatformAndProfileId(platform: string, profileId: string): Promise<SocialProfile | undefined> {
    const [profile] = await db
      .select()
      .from(socialProfiles)
      .where(and(
        eq(socialProfiles.platform, platform),
        eq(socialProfiles.profileId, profileId)
      ));
    return profile || undefined;
  }

  async createProfile(profile: InsertSocialProfile): Promise<SocialProfile> {
    const [newProfile] = await db
      .insert(socialProfiles)
      .values(profile)
      .returning();
    return newProfile;
  }

  async updateProfile(id: string, updates: Partial<SocialProfile>): Promise<SocialProfile | undefined> {
    const [profile] = await db
      .update(socialProfiles)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(socialProfiles.id, id))
      .returning();
    return profile || undefined;
  }

  async deleteProfile(id: string): Promise<boolean> {
    const result = await db
      .delete(socialProfiles)
      .where(eq(socialProfiles.id, id))
      .returning();
    return result.length > 0;
  }

  // Tenant profile sharing operations
  async getSharedProfiles(tenantId: string): Promise<TenantSocialProfile[]> {
    return await db
      .select()
      .from(tenantSocialProfiles)
      .where(and(
        eq(tenantSocialProfiles.tenantId, tenantId),
        eq(tenantSocialProfiles.isActive, true)
      ))
      .orderBy(desc(tenantSocialProfiles.sharedAt));
  }

  async getSharedProfile(tenantId: string, profileId: string): Promise<TenantSocialProfile | undefined> {
    const [share] = await db
      .select()
      .from(tenantSocialProfiles)
      .where(and(
        eq(tenantSocialProfiles.tenantId, tenantId),
        eq(tenantSocialProfiles.profileId, profileId)
      ));
    return share || undefined;
  }

  async shareProfileWithTenant(share: InsertTenantSocialProfile): Promise<TenantSocialProfile> {
    const [newShare] = await db
      .insert(tenantSocialProfiles)
      .values(share)
      .returning();
    return newShare;
  }

  async updateSharedProfile(id: string, updates: Partial<TenantSocialProfile>): Promise<TenantSocialProfile | undefined> {
    const [share] = await db
      .update(tenantSocialProfiles)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(tenantSocialProfiles.id, id))
      .returning();
    return share || undefined;
  }

  async unshareProfile(id: string): Promise<boolean> {
    const result = await db
      .delete(tenantSocialProfiles)
      .where(eq(tenantSocialProfiles.id, id))
      .returning();
    return result.length > 0;
  }

  // Brand Profile operations
  async getBrandProfile(tenantId: string): Promise<BrandProfile | undefined> {
    const [profile] = await db
      .select()
      .from(brandProfiles)
      .where(eq(brandProfiles.tenantId, tenantId));
    return profile || undefined;
  }

  async createBrandProfile(profile: InsertBrandProfile & { tenantId: string }): Promise<BrandProfile> {
    const [newProfile] = await db
      .insert(brandProfiles)
      .values(profile)
      .returning();
    return newProfile;
  }

  async updateBrandProfile(tenantId: string, updates: Partial<BrandProfile>): Promise<BrandProfile | undefined> {
    const [profile] = await db
      .update(brandProfiles)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(brandProfiles.tenantId, tenantId))
      .returning();
    return profile || undefined;
  }

  // Notification operations
  async getNotifications(tenantId: string, userId: string, unreadOnly?: boolean): Promise<Notification[]> {
    const conditions = [
      eq(notifications.tenantId, tenantId),
      eq(notifications.userId, userId)
    ];
    
    if (unreadOnly) {
      conditions.push(eq(notifications.isRead, false));
    }
    
    return await db
      .select()
      .from(notifications)
      .where(and(...conditions))
      .orderBy(desc(notifications.createdAt));
  }

  async createNotification(notification: InsertNotification & { tenantId: string; userId: string }): Promise<Notification> {
    const [newNotification] = await db
      .insert(notifications)
      .values(notification)
      .returning();
    return newNotification;
  }

  async markNotificationAsRead(id: string): Promise<Notification | undefined> {
    const [notification] = await db
      .update(notifications)
      .set({ isRead: true, readAt: new Date() })
      .where(eq(notifications.id, id))
      .returning();
    return notification || undefined;
  }

  async deleteNotification(id: string): Promise<boolean> {
    const result = await db
      .delete(notifications)
      .where(eq(notifications.id, id))
      .returning();
    return result.length > 0;
  }
}

export const storage = new DatabaseStorage();
