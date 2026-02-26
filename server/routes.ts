import type { Express } from "express";
import express from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { 
  insertUserSchema, 
  insertTenantSchema,
  insertTenantUserSchema,
  insertSocialAccountSchema, 
  insertPostSchema,
  insertContentRequestSchema,
  generateSinglePostSchema,
  generateBatchPostsSchema,
  updateUserSchema,
  updateTenantSchema,
  updateSocialAccountSchema,
  updatePostSchema,
  insertBrandProfileSchema,
  updateBrandProfileSchema,
  TIER_LIMITS,
  socialPlatformEnum,
  type SocialPlatform,
  type BillingTier,
  type Tenant,
  type User,
  type SocialAccount,
  type Post,
  type ContentRequest,
  tenants,
  users,
  tenantUsers,
  socialAccounts,
  posts,
  contentRequests,
  postApprovals,
  subscriptions,
  roles,
  teamInvitations,
  socialConnectors,
  socialProfiles,
  tenantSocialProfiles,
  brandProfiles
} from "@shared/schema";
import { getUncachableStripeClient, getStripePublishableKey } from './stripeClient';
import { stripeService } from './stripeService';
import { 
  authenticateClerk, 
  authorizeUser,
  invalidateUserCache,
  authenticateClerkDeferRLS
} from './clerk-auth';
import { createClerkClient } from "@clerk/backend";
import { createSafeSocialAccounts, createSafeSocialAccount } from '@shared/types';
import { resolveProfilesToConnectors, groupByPlatform } from './profileResolver';
import { 
  calculatePerformanceScore, 
  extractTopics, 
  determineContentType,
  getIndustryBenchmark 
} from './services/performanceScoring';
import { 
  anonymizePosts,
  extractContentPatterns,
  type AnonymizedPost
} from './services/dataAnonymization';
import { rateLimit, rateLimitByTenant } from './rateLimiter';
import { enqueueWebhookJob, getQueueStatus } from './webhookQueue';
import { addSSEClient, broadcastNotification, broadcastContentRequestUpdate, getSSEStats } from './notificationSSE';
import { cacheGet, cacheSet, cacheDel } from './redis';

// Initialize Clerk client for server-side operations
const clerkClient = createClerkClient({ 
  secretKey: process.env.CLERK_SECRET_KEY 
});

// Role mapping between database roles and Clerk organization roles
// Note: Based on Clerk's actual role format with double prefix
const ROLE_MAPPING = {
  'tenant_admin': 'org:org_tenant_admin',
  'admin': 'org:org_system_admin',
  'posting_user': 'org:org_posting_user',
  'connect_only': 'org:org_connect_only',
  'viewer': 'org:org_tenant_viewer'
} as const;

// Helper function to map database role to Clerk role
function mapDatabaseRoleToClerk(roleKey: string): string {
  return ROLE_MAPPING[roleKey as keyof typeof ROLE_MAPPING] || 'org:tenant_viewer';
}

// Helper function to map Clerk role to database role
function mapClerkRoleToDatabase(clerkRole: string): string {
  const entry = Object.entries(ROLE_MAPPING).find(([_, clerkRoleValue]) => clerkRoleValue === clerkRole);
  return entry ? entry[0] : 'viewer';
}
import { 
  generateLinkedInAuthUrl, 
  exchangeCodeForToken, 
  getLinkedInProfile, 
  postToLinkedIn, 
  encryptToken, 
  decryptToken,
  refreshLinkedInToken,
  isTokenExpired
} from './linkedinAuth';
import { 
  ObjectStorageService, 
  ObjectNotFoundError 
} from './objectStorage';
import { ObjectPermission } from './objectAcl';
import { db } from './db';
import { eq, and, or, isNull, sql, inArray, lt } from 'drizzle-orm';
import { z } from 'zod';
import { registerConnectorRoutes } from './connectorRoutes';
import { firecrawlService } from './services/firecrawlService';
import { createClient } from '@supabase/supabase-js';
import multer from 'multer';
import path from 'path';

// Stripe client is now managed via stripeClient.ts using Replit connector
// Use getUncachableStripeClient() for direct Stripe API calls
// Use stripeService for common operations

// Initialize Supabase client for server-side storage operations
const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

// Configure multer for file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB max
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== '.md') {
      return cb(new Error('Only .md files are allowed'));
    }
    cb(null, true);
  }
});

export async function registerRoutes(app: Express): Promise<Server> {
  registerConnectorRoutes(app);

  app.use('/api/', rateLimit('api'));

  // Public endpoint to get Clerk configuration
  app.get("/api/config/clerk", (req, res) => {
    res.json({ 
      publishableKey: process.env.CLERK_PUBLISHABLE_KEY || "" 
    });
  });

  // Object Storage endpoints for image uploads
  // Protected file serving endpoint - Express 5 requires named wildcards
  app.get("/objects/{*splat}", authenticateClerk, async (req, res) => {
    const userId = req.user!.id;
    const objectStorageService = new ObjectStorageService();
    try {
      const pathParam = (req.params as any).splat || req.path.replace(/^\/objects\//, "");
      const objectFile = await objectStorageService.getObjectEntityFile(pathParam);
      const canAccess = await objectStorageService.canAccessObjectEntity({
        objectFile,
        userId: userId,
        requestedPermission: ObjectPermission.READ,
      });
      if (!canAccess) {
        return res.sendStatus(401);
      }
      objectStorageService.downloadObject(objectFile, res);
    } catch (error) {
      console.error("Error checking object access:", error);
      if (error instanceof ObjectNotFoundError) {
        return res.sendStatus(404);
      }
      return res.sendStatus(500);
    }
  });

  // Get upload URL for images
  app.post("/api/objects/upload", authenticateClerk, async (req, res) => {
    try {
      const objectStorageService = new ObjectStorageService();
      const uploadURL = await objectStorageService.getObjectEntityUploadURL();
      res.json({ uploadURL });
    } catch (error) {
      console.error("Error getting upload URL:", error);
      res.status(500).json({ error: "Failed to get upload URL" });
    }
  });

  // Set ACL policy for uploaded images
  app.put("/api/objects/media", authenticateClerk, async (req, res) => {
    const { mediaURL } = req.body;
    if (!mediaURL) {
      return res.status(400).json({ error: "mediaURL is required" });
    }

    const userId = req.user!.id;
    try {
      const objectStorageService = new ObjectStorageService();
      const objectPath = await objectStorageService.trySetObjectEntityAclPolicy(mediaURL, {
        owner: userId,
        visibility: "public", // Social media images should be public
      });

      res.status(200).json({ objectPath });
    } catch (error) {
      console.error("Error setting media ACL:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // LinkedIn OAuth - DEPRECATED: redirects to connector flow
  // Kept for backwards compatibility
  app.get("/api/auth/linkedin", authenticateClerk, async (req, res) => {
    try {
      // Redirect to connector auth endpoint
      const response = await fetch(`${req.protocol}://${req.get('host')}/api/connectors/linkedin/auth`, {
        headers: {
          'Authorization': req.headers.authorization || '',
        },
      });
      const data = await response.json();
      res.json(data);
    } catch (error) {
      console.error("LinkedIn auth URL generation failed:", error);
      res.status(500).json({ error: "Failed to generate LinkedIn auth URL" });
    }
  });

  // LinkedIn callback - DEPRECATED: redirects to connector flow
  // Kept for backwards compatibility with old OAuth app configuration
  app.get("/api/auth/linkedin/callback", async (req, res) => {
    // Simply redirect to the connector callback with the same query params
    const queryString = new URLSearchParams(req.query as Record<string, string>).toString();
    res.redirect(`/api/connectors/linkedin/callback?${queryString}`);
  });

  // Direct Stripe billing integration (secure, consolidated)

  // Tenant Management Endpoints
  app.post("/api/tenants", authenticateClerk, async (req, res) => {
    try {
      const tenantData = insertTenantSchema.parse(req.body);
      
      // Check if user already has a tenant (idempotency check)
      const existingUser = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
      if (existingUser.length && existingUser[0].currentTenantId) {
        // Return existing tenant instead of creating a new one
        const existingTenant = await db.select().from(tenants).where(eq(tenants.id, existingUser[0].currentTenantId)).limit(1);
        if (existingTenant.length) {
          console.log(`User ${req.user!.id} already has tenant ${existingTenant[0].id}, returning existing tenant`);
          return res.status(200).json(existingTenant[0]);
        }
      }
      
      // Create tenant first to get tenant ID
      const newTenants = await db.insert(tenants).values(tenantData).returning();
      const newTenant = newTenants[0];
      
      try {
        // Check if user already has a Clerk organization (Clerk auto-creates personal workspaces)
        const userOrganizations = await clerkClient.users.getOrganizationMembershipList({
          userId: req.user!.id
        });

        let clerkOrgId: string;
        
        if (userOrganizations.data && userOrganizations.data.length > 0) {
          // Use existing Clerk organization instead of creating a duplicate
          const existingOrg = userOrganizations.data[0].organization;
          clerkOrgId = existingOrg.id;
          
          // Update the organization's metadata to link to our tenant
          await clerkClient.organizations.updateOrganization(existingOrg.id, {
            publicMetadata: { 
              tenantId: newTenant.id,
              isKlouterTenant: true
            }
          });
          
          console.log(`Using existing Clerk organization ${clerkOrgId} for tenant ${newTenant.id}`);
        } else {
          // Create new Clerk organization only if user doesn't have one
          const organization = await clerkClient.organizations.createOrganization({
            name: tenantData.name || `Organization ${newTenant.id}`,
            slug: `tenant-${newTenant.id}`,
            publicMetadata: { 
              tenantId: newTenant.id,
              isKlouterTenant: true
            }
          });
          
          clerkOrgId = organization.id;

          // Add the creator as organization admin in Clerk
          await clerkClient.organizations.createOrganizationMembership({
            organizationId: organization.id,
            userId: req.user!.id,
            role: 'org:admin'
          });

          console.log(`Created new Clerk organization ${clerkOrgId} for tenant ${newTenant.id}`);
        }

        // Update tenant with Clerk organization ID
        await db
          .update(tenants)
          .set({ clerkOrgId })
          .where(eq(tenants.id, newTenant.id));
        
      } catch (clerkError) {
        console.error("Error managing Clerk organization:", clerkError);
        // Continue even if Clerk org management fails - can be fixed later
      }
      
      // Make current user the owner of this tenant (use tenant_admin role)
      const tenantAdminRole = await storage.getRoleByKey("tenant_admin");
      if (tenantAdminRole) {
        await db.insert(tenantUsers).values({
          tenantId: newTenant.id,
          userId: req.user!.id,
          roleId: tenantAdminRole.id,
        });
      }
      
      await db
        .update(users)
        .set({ currentTenantId: newTenant.id })
        .where(eq(users.id, req.user!.id));
      
      await invalidateUserCache(req.user!.id);
      
      res.status(201).json(newTenant);
    } catch (error) {
      console.error("Error creating tenant:", error);
      res.status(500).json({ error: "Failed to create tenant" });
    }
  });

  // Migration endpoint for existing tenants to create Clerk organizations
  app.post("/api/tenants/migrate-organizations", authenticateClerk, async (req, res) => {
    try {
      // Only allow tenant admins to run migration
      const user = await db
        .select()
        .from(users)
        .where(eq(users.id, req.user!.id))
        .limit(1);
        
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const tenantId = user[0].currentTenantId;
      const hasPermission = await storage.hasPermission(tenantId, req.user!.id, "manage_tenant");

      if (!hasPermission) {
        return res.status(403).json({ error: "Access denied - insufficient permissions" });
      }

      // Get all tenants without Clerk organizations
      const tenantsToMigrate = await db
        .select()
        .from(tenants)
        .where(isNull(tenants.clerkOrgId));

      const migrationResults = [];

      for (const tenant of tenantsToMigrate) {
        try {
          // Create Clerk organization for this tenant
          const organization = await clerkClient.organizations.createOrganization({
            name: tenant.name || `Organization ${tenant.id}`,
            slug: `tenant-${tenant.id}`,
            publicMetadata: { 
              tenantId: tenant.id,
              isKlouterTenant: true
            }
          });

          // Update tenant with Clerk organization ID
          await db
            .update(tenants)
            .set({ clerkOrgId: organization.id })
            .where(eq(tenants.id, tenant.id));

          // Find the tenant admin for this tenant and add them to the organization
          const tenantAdmin = await db
            .select({
              userId: tenantUsers.userId
            })
            .from(tenantUsers)
            .innerJoin(roles, eq(tenantUsers.roleId, roles.id))
            .where(
              and(
                eq(tenantUsers.tenantId, tenant.id),
                eq(roles.roleKey, "tenant_admin"),
                eq(tenantUsers.isActive, true)
              )
            )
            .limit(1);

          if (tenantAdmin.length > 0) {
            try {
              await clerkClient.organizations.createOrganizationMembership({
                organizationId: organization.id,
                userId: tenantAdmin[0].userId,
                role: 'org:admin'
              });
            } catch (membershipError) {
              console.error(`Error adding admin to organization ${organization.id}:`, membershipError);
            }
          }

          migrationResults.push({
            tenantId: tenant.id,
            tenantName: tenant.name,
            organizationId: organization.id,
            status: 'success'
          });

          console.log(`Successfully migrated tenant ${tenant.id} to Clerk organization ${organization.id}`);
          
        } catch (error) {
          console.error(`Error migrating tenant ${tenant.id}:`, error);
          migrationResults.push({
            tenantId: tenant.id,
            tenantName: tenant.name,
            status: 'error',
            error: error instanceof Error ? error.message : String(error)
          });
        }
      }

      res.json({
        message: `Migration completed. Processed ${tenantsToMigrate.length} tenants`,
        results: migrationResults,
        summary: {
          total: tenantsToMigrate.length,
          successful: migrationResults.filter(r => r.status === 'success').length,
          failed: migrationResults.filter(r => r.status === 'error').length
        }
      });

    } catch (error) {
      console.error("Migration error:", error);
      res.status(500).json({ error: "Failed to migrate tenants" });
    }
  });
  
  app.get("/api/tenants/current", authenticateClerkDeferRLS, async (req, res) => {
    try {
      const userId = req.user!.id;
      const cacheKey = `tenant_current:${userId}`;
      const cached = await cacheGet<{ tenant: any }>(cacheKey);
      if (cached) {
        return res.json(cached);
      }

      await req.ensureRLS!();
      const user = await db
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
        
      if (!user.length || !user[0].currentTenantId) {
        const result = { tenant: null };
        await cacheSet(cacheKey, result, 120);
        return res.json(result);
      }
      
      const tenant = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, user[0].currentTenantId))
        .limit(1);
        
      const result = { tenant: tenant.length > 0 ? tenant[0] : null };
      await cacheSet(cacheKey, result, 120);
      res.json(result);
    } catch (error) {
      console.error("Error fetching current tenant:", error);
      res.status(500).json({ error: "Failed to fetch current tenant" });
    }
  });

  // Onboarding Endpoints
  app.get("/api/tenants/onboarding-status", authenticateClerk, async (req, res) => {
    try {
      const user = await db
        .select()
        .from(users)
        .where(eq(users.id, req.user!.id))
        .limit(1);
        
      if (!user.length || !user[0].currentTenantId) {
        return res.status(404).json({ error: "Tenant not found" });
      }
      
      const tenant = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, user[0].currentTenantId))
        .limit(1);
        
      if (!tenant.length) {
        return res.status(404).json({ error: "Tenant not found" });
      }
      
      res.json({
        completed: tenant[0].onboardingCompleted,
        currentStep: tenant[0].onboardingStep,
        savedData: tenant[0].onboardingData
      });
    } catch (error) {
      console.error("Error fetching onboarding status:", error);
      res.status(500).json({ error: "Failed to fetch onboarding status" });
    }
  });

  app.patch("/api/tenants/onboarding-progress", authenticateClerk, async (req, res) => {
    try {
      const progressSchema = z.object({
        step: z.number().min(0).max(4),
        data: z.record(z.string(), z.any())
      });

      const { step, data } = progressSchema.parse(req.body);
      
      const user = await db
        .select()
        .from(users)
        .where(eq(users.id, req.user!.id))
        .limit(1);
        
      if (!user.length || !user[0].currentTenantId) {
        return res.status(404).json({ error: "Tenant not found" });
      }
      
      await db
        .update(tenants)
        .set({ 
          onboardingStep: step, 
          onboardingData: data,
          updatedAt: new Date()
        })
        .where(eq(tenants.id, user[0].currentTenantId));
      
      res.json({ success: true, message: "Progress saved" });
    } catch (error) {
      console.error("Error saving onboarding progress:", error);
      res.status(500).json({ error: "Failed to save progress" });
    }
  });

  app.post("/api/tenants/complete-onboarding", authenticateClerk, async (req, res) => {
    try {
      const user = await db
        .select()
        .from(users)
        .where(eq(users.id, req.user!.id))
        .limit(1);
        
      if (!user.length || !user[0].currentTenantId) {
        return res.status(404).json({ error: "Tenant not found" });
      }

      const tenantId = user[0].currentTenantId;
      
      // Get the tenant to retrieve onboarding data
      const tenant = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!tenant.length) {
        return res.status(404).json({ error: "Tenant not found" });
      }

      // Save onboarding data to brand profile before clearing it
      // Only create profile if it doesn't exist to avoid overwriting user edits
      if (tenant[0].onboardingData) {
        const onboardingData = tenant[0].onboardingData as any;
        
        // Check if brand profile already exists
        const existingProfile = await db
          .select()
          .from(brandProfiles)
          .where(eq(brandProfiles.tenantId, tenantId))
          .limit(1);

        const brandProfileData = {
          websiteUrl: onboardingData.websiteUrl || null,
          brandVoiceSummary: onboardingData.brandVoiceSummary || null,
          toneTraits: onboardingData.toneTraits || [],
          targetAudience: onboardingData.targetAudience || null,
          industries: onboardingData.industries || [],
          topics: onboardingData.topics || [],
          brandKeywords: onboardingData.brandKeywords || [],
          communicationGoals: onboardingData.communicationGoals || [],
          additionalContext: onboardingData.additionalContext || null,
          brandDocumentUrls: onboardingData.uploadedFiles?.map((f: any) => f.url) || [],
        };

        if (!existingProfile.length) {
          // Create new brand profile
          await db
            .insert(brandProfiles)
            .values({
              tenantId,
              ...brandProfileData
            });
          
          console.log(`Created brand profile for tenant ${tenantId} from onboarding data`);
        } else {
          // Check if profile is essentially empty (only has document URLs from file upload)
          const profile = existingProfile[0];
          const hasContent = profile.websiteUrl || profile.brandVoiceSummary || 
                           (profile.toneTraits && profile.toneTraits.length > 0) ||
                           profile.targetAudience ||
                           (profile.industries && profile.industries.length > 0) ||
                           (profile.topics && profile.topics.length > 0) ||
                           (profile.brandKeywords && profile.brandKeywords.length > 0) ||
                           (profile.communicationGoals && profile.communicationGoals.length > 0) ||
                           profile.additionalContext;

          if (!hasContent) {
            // Profile exists but is empty (probably just from file upload), update it
            await db
              .update(brandProfiles)
              .set({
                ...brandProfileData,
                updatedAt: new Date()
              })
              .where(eq(brandProfiles.tenantId, tenantId));
            
            console.log(`Updated empty brand profile for tenant ${tenantId} with onboarding data`);
          } else {
            console.log(`Brand profile already has content for tenant ${tenantId}, skipping update to preserve user edits`);
          }
        }
      }
      
      // Mark onboarding as completed and clear temporary data
      await db
        .update(tenants)
        .set({ 
          onboardingCompleted: true,
          onboardingStep: 0,
          onboardingData: null,
          updatedAt: new Date()
        })
        .where(eq(tenants.id, tenantId));
      
      res.json({ success: true, message: "Onboarding completed" });
    } catch (error) {
      console.error("Error completing onboarding:", error);
      res.status(500).json({ error: "Failed to complete onboarding" });
    }
  });

  app.patch("/api/tenants/:id/name", authenticateClerk, async (req, res) => {
    try {
      const nameSchema = z.object({
        name: z.string().min(1)
      });

      const { name } = nameSchema.parse(req.body);
      const tenantId = req.params.id;
      
      // Check user has access to this tenant
      const user = await db
        .select()
        .from(users)
        .where(eq(users.id, req.user!.id))
        .limit(1);
        
      if (!user.length || user[0].currentTenantId !== tenantId) {
        return res.status(403).json({ error: "Access denied" });
      }
      
      // Update tenant name
      await db
        .update(tenants)
        .set({ name, updatedAt: new Date() })
        .where(eq(tenants.id, tenantId));
      
      // Update Clerk organization name if exists
      const tenant = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);
        
      if (tenant.length && tenant[0].clerkOrgId) {
        try {
          await clerkClient.organizations.updateOrganization(tenant[0].clerkOrgId, {
            name
          });
        } catch (clerkError) {
          console.error("Error updating Clerk org name:", clerkError);
          // Continue even if Clerk update fails
        }
      }
      
      res.json({ success: true, message: "Tenant name updated" });
    } catch (error) {
      console.error("Error updating tenant name:", error);
      res.status(500).json({ error: "Failed to update tenant name" });
    }
  });

  app.post("/api/brand-documents/upload", authenticateClerk, upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: "No file provided" });
      }

      const user = await db
        .select()
        .from(users)
        .where(eq(users.id, req.user!.id))
        .limit(1);
        
      if (!user.length || !user[0].currentTenantId) {
        return res.status(404).json({ error: "Tenant not found" });
      }

      const tenantId = user[0].currentTenantId;
      
      // Check existing brand documents count
      const brandProfile = await db
        .select()
        .from(brandProfiles)
        .where(eq(brandProfiles.tenantId, tenantId))
        .limit(1);
      
      const currentUrls = brandProfile[0]?.brandDocumentUrls || [];
      if (currentUrls.length >= 5) {
        return res.status(400).json({ error: "Maximum 5 brand documents allowed" });
      }
      
      // Generate unique filename
      const timestamp = Date.now();
      const safeFilename = req.file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
      const filename = `${timestamp}_${safeFilename}`;
      const filePath = `${tenantId}/brand-docs/${filename}`;
      
      // Upload to Supabase storage
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('tenant-storage')
        .upload(filePath, req.file.buffer, {
          contentType: 'text/markdown',
          upsert: false
        });
      
      if (uploadError) {
        throw uploadError;
      }
      
      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from('tenant-storage')
        .getPublicUrl(filePath);
      
      // Update or create brand profile with new URL
      if (brandProfile.length > 0) {
        await db
          .update(brandProfiles)
          .set({ 
            brandDocumentUrls: [...currentUrls, publicUrl],
            updatedAt: new Date()
          })
          .where(eq(brandProfiles.tenantId, tenantId));
      } else {
        await db
          .insert(brandProfiles)
          .values({
            tenantId,
            brandDocumentUrls: [publicUrl]
          });
      }
      
      res.json({ 
        success: true, 
        url: publicUrl,
        filename: safeFilename
      });
    } catch (error) {
      console.error("Error uploading brand document:", error);
      if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ error: "File too large. Max size is 5MB" });
        }
      }
      res.status(500).json({ error: "Failed to upload document" });
    }
  });

  app.delete("/api/brand-documents/:filename", authenticateClerk, async (req, res) => {
    try {
      const user = await db
        .select()
        .from(users)
        .where(eq(users.id, req.user!.id))
        .limit(1);
        
      if (!user.length || !user[0].currentTenantId) {
        return res.status(404).json({ error: "Tenant not found" });
      }

      const tenantId = user[0].currentTenantId;
      const filename = req.params.filename;
      const filePath = `${tenantId}/brand-docs/${filename}`;
      
      // Delete from Supabase storage
      const { error: deleteError } = await supabase.storage
        .from('tenant-storage')
        .remove([filePath]);
      
      if (deleteError) {
        throw deleteError;
      }
      
      // Update brand profile to remove URL from array
      const brandProfile = await db
        .select()
        .from(brandProfiles)
        .where(eq(brandProfiles.tenantId, tenantId))
        .limit(1);
      
      if (brandProfile.length && brandProfile[0].brandDocumentUrls) {
        const updatedUrls = brandProfile[0].brandDocumentUrls.filter(
          url => !url.includes(filename)
        );
        
        await db
          .update(brandProfiles)
          .set({ 
            brandDocumentUrls: updatedUrls,
            updatedAt: new Date()
          })
          .where(eq(brandProfiles.tenantId, tenantId));
      }
      
      res.json({ success: true, message: "Document deleted" });
    } catch (error) {
      console.error("Error deleting brand document:", error);
      res.status(500).json({ error: "Failed to delete document" });
    }
  });

  // Tenant Settings Endpoints
  app.get("/api/settings/tenant", authenticateClerk, async (req, res) => {
    try {
      const user = await db
        .select()
        .from(users)
        .where(eq(users.id, req.user!.id))
        .limit(1);
        
      if (!user.length || !user[0].currentTenantId) {
        return res.status(404).json({ error: "Tenant not found" });
      }
      
      const tenant = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, user[0].currentTenantId))
        .limit(1);
        
      if (!tenant.length) {
        return res.status(404).json({ error: "Tenant not found" });
      }
      
      res.json({ autoApproveAIPosts: tenant[0].autoApproveAIPosts });
    } catch (error) {
      console.error("Error fetching tenant settings:", error);
      res.status(500).json({ error: "Failed to fetch tenant settings" });
    }
  });

  app.patch("/api/settings/tenant", authenticateClerk, async (req, res) => {
    try {
      const updateSettingsSchema = z.object({
        autoApproveAIPosts: z.boolean().optional(),
        shareDataForAILearning: z.boolean().optional(),
      });

      const validatedData = updateSettingsSchema.parse(req.body);
      
      const user = await db
        .select()
        .from(users)
        .where(eq(users.id, req.user!.id))
        .limit(1);
        
      if (!user.length || !user[0].currentTenantId) {
        return res.status(404).json({ error: "Tenant not found" });
      }
      
      const updatedTenants = await db
        .update(tenants)
        .set(validatedData)
        .where(eq(tenants.id, user[0].currentTenantId))
        .returning();
        
      if (!updatedTenants.length) {
        return res.status(404).json({ error: "Tenant not found" });
      }
      
      const userId = req.user!.id;
      await cacheDel(`tenant_current:${userId}`, `dashboard:${user[0].currentTenantId}`);

      res.json({ 
        autoApproveAIPosts: updatedTenants[0].autoApproveAIPosts,
        shareDataForAILearning: updatedTenants[0].shareDataForAILearning
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid request body", details: error.issues });
      }
      console.error("Error updating tenant settings:", error);
      res.status(500).json({ error: "Failed to update tenant settings" });
    }
  });

  // Brand Profile endpoints
  app.get("/api/brand-profiles", authenticateClerk, async (req, res) => {
    try {
      const tenantId = req.user!.tenantId;
      if (!tenantId) {
        return res.status(404).json({ error: "Tenant not found" });
      }
      
      // Check if user is admin or tenant_admin — set RLS config inline so it runs
      // on the same connection as the query (connection pool safe)
      const userRole = await db.execute(
        sql`WITH ctx AS (
              SELECT set_config('app.current_user_id', ${req.user!.id}, false),
                     set_config('app.current_tenant_id', ${tenantId}, false)
            )
            SELECT r.role_key FROM ctx, tenant_users tu
            INNER JOIN roles r ON tu.role_id = r.id
            WHERE tu.user_id = ${req.user!.id} AND tu.tenant_id = ${tenantId}
            LIMIT 1`
      );
      
      const roleKey = userRole.rows?.[0]?.role_key as string | undefined;
      if (!roleKey || !['admin', 'tenant_admin'].includes(roleKey)) {
        console.warn(`[BrandProfile] Access denied for user ${req.user!.id}, role: ${roleKey || 'none'}`);
        return res.status(403).json({ error: "Only administrators can access brand profiles" });
      }
      
      const brandProfile = await storage.getBrandProfile(tenantId);
      
      if (!brandProfile) {
        return res.status(404).json({ error: "Brand profile not found" });
      }
      
      res.json(brandProfile);
    } catch (error) {
      console.error("Error fetching brand profile:", error);
      res.status(500).json({ error: "Failed to fetch brand profile" });
    }
  });

  app.post("/api/brand-profiles", authenticateClerk, async (req, res) => {
    try {
      const tenantId = req.user!.tenantId;
      if (!tenantId) {
        return res.status(404).json({ error: "Tenant not found" });
      }
      
      // Check if brand profile already exists
      const existingProfile = await storage.getBrandProfile(tenantId);
      if (existingProfile) {
        return res.status(409).json({ error: "Brand profile already exists for this tenant" });
      }
      
      // Validate request body
      const validatedData = insertBrandProfileSchema.parse(req.body);
      
      const brandProfileData = {
        tenantId: tenantId,
        ...validatedData,
      };
      
      const brandProfile = await storage.createBrandProfile(brandProfileData);
      
      res.status(201).json(brandProfile);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid request body", details: error.issues });
      }
      console.error("Error creating brand profile:", error);
      res.status(500).json({ error: "Failed to create brand profile" });
    }
  });

  app.patch("/api/brand-profiles", authenticateClerk, async (req, res) => {
    try {
      const tenantId = req.user!.tenantId;
      if (!tenantId) {
        return res.status(404).json({ error: "Tenant not found" });
      }
      
      // Check if user is admin or tenant_admin — set RLS config inline so it runs
      // on the same connection as the query (connection pool safe)
      const userRole = await db.execute(
        sql`WITH ctx AS (
              SELECT set_config('app.current_user_id', ${req.user!.id}, false),
                     set_config('app.current_tenant_id', ${tenantId}, false)
            )
            SELECT r.role_key FROM ctx, tenant_users tu
            INNER JOIN roles r ON tu.role_id = r.id
            WHERE tu.user_id = ${req.user!.id} AND tu.tenant_id = ${tenantId}
            LIMIT 1`
      );
      
      const roleKey = userRole.rows?.[0]?.role_key as string | undefined;
      if (!roleKey || !['admin', 'tenant_admin'].includes(roleKey)) {
        console.warn(`[BrandProfile] Update denied for user ${req.user!.id}, role: ${roleKey || 'none'}`);
        return res.status(403).json({ error: "Only administrators can update brand profiles" });
      }
      
      // Validate request body
      const validatedData = updateBrandProfileSchema.parse(req.body);
      
      const updatedProfile = await storage.updateBrandProfile(
        tenantId,
        validatedData
      );
      
      if (!updatedProfile) {
        return res.status(404).json({ error: "Brand profile not found" });
      }
      
      res.json(updatedProfile);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid request body", details: error.issues });
      }
      console.error("Error updating brand profile:", error);
      res.status(500).json({ error: "Failed to update brand profile" });
    }
  });

  // Analyze website and extract brand profile using Firecrawl
  app.post("/api/brand-profiles/analyze", authenticateClerk, async (req, res) => {
    try {
      const tenantId = req.user!.tenantId;
      if (!tenantId) {
        return res.status(404).json({ error: "Tenant not found" });
      }
      
      // Check if user is admin or tenant_admin — set RLS config inline so it runs
      // on the same connection as the query (connection pool safe)
      const userRole = await db.execute(
        sql`WITH ctx AS (
              SELECT set_config('app.current_user_id', ${req.user!.id}, false),
                     set_config('app.current_tenant_id', ${tenantId}, false)
            )
            SELECT r.role_key FROM ctx, tenant_users tu
            INNER JOIN roles r ON tu.role_id = r.id
            WHERE tu.user_id = ${req.user!.id} AND tu.tenant_id = ${tenantId}
            LIMIT 1`
      );
      
      const roleKey = userRole.rows?.[0]?.role_key as string | undefined;
      if (!roleKey || !['admin', 'tenant_admin'].includes(roleKey)) {
        console.warn(`[BrandProfile] Analyze denied for user ${req.user!.id}, role: ${roleKey || 'none'}`);
        return res.status(403).json({ error: "Only administrators can analyze websites" });
      }
      
      // Validate request
      const { websiteUrl } = req.body;
      if (!websiteUrl || typeof websiteUrl !== 'string') {
        return res.status(400).json({ error: "Website URL is required" });
      }
      
      // Analyze website using Firecrawl
      const analysis = await firecrawlService.analyzeWebsite(websiteUrl);
      
      res.json(analysis);
    } catch (error) {
      console.error("Error analyzing website:", error);
      res.status(500).json({ 
        error: "Failed to analyze website", 
        details: error instanceof Error ? error.message : 'Unknown error' 
      });
    }
  });

  app.get("/api/billing/subscription", authenticateClerk, async (req, res) => {
    try {
      const stripe = await getUncachableStripeClient();
      
      // Find customer by email
      const customers = await stripe.customers.list({
        email: req.user!.email,
        limit: 1,
      });

      if (customers.data.length === 0) {
        return res.json({ subscription: null, customer: null });
      }

      const customer = customers.data[0];
      
      // Get active subscriptions
      const subscriptions = await stripe.subscriptions.list({
        customer: customer.id,
        status: 'active',
        limit: 1,
      });

      const subscription = subscriptions.data.length > 0 ? subscriptions.data[0] : null;

      res.json({ subscription, customer });
    } catch (error) {
      console.error('Error fetching subscription:', error);
      res.status(500).json({ error: "Failed to fetch subscription" });
    }
  });

  // Products endpoint - uses stripe-replit-sync database
  app.get("/api/billing/products", authenticateClerk, async (req, res) => {
    try {
      // Query products from stripe schema (synced by stripe-replit-sync)
      const products = await stripeService.listProductsWithPrices();
      
      // Group by product
      const productsMap = new Map();
      for (const row of products as any[]) {
        if (!productsMap.has(row.product_id)) {
          productsMap.set(row.product_id, {
            id: row.product_id,
            name: row.product_name,
            description: row.product_description,
            active: row.product_active,
            metadata: row.product_metadata,
            prices: []
          });
        }
        if (row.price_id) {
          productsMap.get(row.product_id).prices.push({
            id: row.price_id,
            unit_amount: row.unit_amount,
            currency: row.currency,
            recurring: row.recurring,
            active: row.price_active,
          });
        }
      }

      res.json({ products: Array.from(productsMap.values()) });
    } catch (error) {
      console.error('Error fetching products:', error);
      res.status(500).json({ error: "Failed to fetch products" });
    }
  });

  // NOTE: Stripe webhook is now handled in index.ts at /api/stripe/webhook
  // This uses stripe-replit-sync for automatic data synchronization

  // User profile management (Clerk handles authentication)
  app.get("/api/user/profile", authenticateClerk, async (req, res) => {
    try {
      // Get user data
      const user = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
      if (!user.length) {
        return res.status(404).json({ error: "User profile not found" });
      }
      
      const userData = user[0];
      
      // Get tenant data if user has a current tenant
      let tenantData = null;
      if (userData.currentTenantId) {
        const tenant = await db.select().from(tenants).where(eq(tenants.id, userData.currentTenantId)).limit(1);
        if (tenant.length > 0) {
          tenantData = tenant[0];
        }
      }
      
      res.json({ user: {
        id: userData.id,
        email: userData.email,
        firstName: userData.firstName,
        lastName: userData.lastName,
        avatarUrl: userData.avatarUrl,
        companyName: tenantData?.name || null,
        industry: tenantData?.industry || null,
        companySize: tenantData?.companySize || null,
        description: tenantData?.description || null,
        tier: tenantData?.tier || 'basic'
      } });
    } catch (error) {
      console.error("Error fetching user profile:", error);
      res.status(500).json({ error: "Failed to fetch user profile" });
    }
  });

  app.put("/api/user/profile", authenticateClerk, async (req, res) => {
    try {
      const updates = req.body;
      
      // Get current user and tenant
      const user = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
      if (!user.length) {
        return res.status(404).json({ error: "User not found" });
      }
      
      const userData = user[0];
      
      // Update user fields if provided
      const userUpdates: any = {};
      if (updates.firstName !== undefined) userUpdates.firstName = updates.firstName;
      if (updates.lastName !== undefined) userUpdates.lastName = updates.lastName;
      if (updates.email !== undefined) userUpdates.email = updates.email;
      
      if (Object.keys(userUpdates).length > 0) {
        await db.update(users).set({ ...userUpdates, updatedAt: new Date() }).where(eq(users.id, req.user!.id));
      }
      
      // Update tenant fields if provided and user has a current tenant
      let tenantData = null;
      if (userData.currentTenantId) {
        const tenantUpdates: any = {};
        if (updates.companyName !== undefined) tenantUpdates.name = updates.companyName;
        if (updates.industry !== undefined) tenantUpdates.industry = updates.industry;
        if (updates.companySize !== undefined) tenantUpdates.companySize = updates.companySize;
        if (updates.description !== undefined) tenantUpdates.description = updates.description;
        
        if (Object.keys(tenantUpdates).length > 0) {
          await db.update(tenants).set({ ...tenantUpdates, updatedAt: new Date() }).where(eq(tenants.id, userData.currentTenantId));
        }
        
        // Get updated tenant data
        const tenant = await db.select().from(tenants).where(eq(tenants.id, userData.currentTenantId)).limit(1);
        if (tenant.length > 0) {
          tenantData = tenant[0];
        }
      }
      
      // Get updated user data
      const updatedUser = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
      const finalUserData = updatedUser[0];

      res.json({ user: {
        id: finalUserData.id,
        email: finalUserData.email,
        firstName: finalUserData.firstName,
        lastName: finalUserData.lastName,
        avatarUrl: finalUserData.avatarUrl,
        companyName: tenantData?.name || null,
        industry: tenantData?.industry || null,
        companySize: tenantData?.companySize || null,
        description: tenantData?.description || null,
        tier: tenantData?.tier || 'basic'
      } });
    } catch (error) {
      console.error("Error updating profile:", error);
      res.status(400).json({ error: "Failed to update profile" });
    }
  });

  // Export account data endpoint - GDPR compliance
  app.post("/api/account/export", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user!.id;
      
      // Get user data
      const userData = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!userData.length) {
        return res.status(404).json({ error: "User not found" });
      }
      
      const user = userData[0];
      const currentTenantId = user.currentTenantId;
      
      // Build export data
      const exportData: any = {
        exportDate: new Date().toISOString(),
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          avatarUrl: user.avatarUrl,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
        },
        tenant: null,
        posts: [],
        socialAccounts: [],
        socialConnectors: [],
        socialProfiles: [],
        tenantSocialProfiles: [],
        brandProfile: null,
        tenantSettings: null,
        teamMembers: [],
      };
      
      // If user has a tenant, export tenant data
      if (currentTenantId) {
        // Get tenant info
        const tenantData = await db.select().from(tenants).where(eq(tenants.id, currentTenantId)).limit(1);
        if (tenantData.length) {
          exportData.tenant = tenantData[0];
        }
        
        // Get posts
        const postsData = await db.select().from(posts).where(eq(posts.tenantId, currentTenantId));
        exportData.posts = postsData;
        
        // Get social accounts (legacy accounts for the tenant)
        const socialAccountsData = await db
          .select()
          .from(socialAccounts)
          .where(eq(socialAccounts.tenantId, currentTenantId));
        exportData.socialAccounts = socialAccountsData.map(acc => ({
          ...acc,
          accessToken: '[REDACTED]',
          refreshToken: '[REDACTED]',
        }));
        
        // Get social connectors (user's owned connectors)
        const connectorsData = await db
          .select()
          .from(socialConnectors)
          .where(eq(socialConnectors.userId, userId));
        exportData.socialConnectors = connectorsData.map(c => ({
          ...c,
          accessToken: '[REDACTED]',
          refreshToken: '[REDACTED]',
        }));
        
        // Get social profiles for the user's connectors
        if (connectorsData.length > 0) {
          const connectorIds = connectorsData.map(c => c.id);
          const profilesData = await db
            .select()
            .from(socialProfiles)
            .where(inArray(socialProfiles.connectorId, connectorIds));
          exportData.socialProfiles = profilesData;
        }
        
        // Get tenant social profiles (shared profiles)
        const tenantSocialProfilesData = await db
          .select()
          .from(tenantSocialProfiles)
          .where(eq(tenantSocialProfiles.tenantId, currentTenantId));
        exportData.tenantSocialProfiles = tenantSocialProfilesData;
        
        // Get brand profile
        const brandProfileData = await db.select().from(brandProfiles).where(eq(brandProfiles.tenantId, currentTenantId)).limit(1);
        if (brandProfileData.length) {
          exportData.brandProfile = brandProfileData[0];
        }
        
        // Tenant settings are part of the tenant object
        if (exportData.tenant) {
          exportData.tenantSettings = {
            autoApproveAIPosts: exportData.tenant.autoApproveAIPosts,
            shareDataForAILearning: exportData.tenant.shareDataForAILearning,
          };
        }
        
        // Get team members (if user is admin)
        const tenantUserRecord = await db
          .select({
            roleKey: roles.roleKey,
          })
          .from(tenantUsers)
          .innerJoin(roles, eq(tenantUsers.roleId, roles.id))
          .where(
            and(
              eq(tenantUsers.tenantId, currentTenantId),
              eq(tenantUsers.userId, userId)
            )
          )
          .limit(1);
        
        if (tenantUserRecord.length && (tenantUserRecord[0].roleKey === 'tenant_admin' || tenantUserRecord[0].roleKey === 'admin')) {
          const teamMembersData = await db
            .select({
              userId: tenantUsers.userId,
              email: users.email,
              firstName: users.firstName,
              lastName: users.lastName,
              roleKey: roles.roleKey,
              roleName: roles.roleName,
              joinedAt: tenantUsers.joinedAt,
              isActive: tenantUsers.isActive,
            })
            .from(tenantUsers)
            .innerJoin(users, eq(tenantUsers.userId, users.id))
            .innerJoin(roles, eq(tenantUsers.roleId, roles.id))
            .where(eq(tenantUsers.tenantId, currentTenantId));
          
          exportData.teamMembers = teamMembersData;
        }
      }
      
      res.json(exportData);
    } catch (error) {
      console.error("Error exporting account data:", error);
      res.status(500).json({ error: "Failed to export account data" });
    }
  });

  // Delete account endpoint - GDPR compliance
  app.delete("/api/account", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user!.id;
      
      // Get user's current tenant and their role
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length) {
        return res.status(404).json({ error: "User not found" });
      }
      
      const currentTenantId = user[0].currentTenantId;
      
      // If user has a tenant, check their role
      if (currentTenantId) {
        const tenantUserRecord = await db
          .select({
            roleKey: roles.roleKey,
            userId: tenantUsers.userId,
          })
          .from(tenantUsers)
          .innerJoin(roles, eq(tenantUsers.roleId, roles.id))
          .where(
            and(
              eq(tenantUsers.tenantId, currentTenantId),
              eq(tenantUsers.userId, userId)
            )
          )
          .limit(1);
        
        // Only tenant_admin can delete the entire tenant
        // Others can only delete their own user account
        if (tenantUserRecord.length && tenantUserRecord[0].roleKey === 'tenant_admin') {
          // Check if there are other tenant admins
          const otherAdmins = await db
            .select({
              roleKey: roles.roleKey,
              userId: tenantUsers.userId,
            })
            .from(tenantUsers)
            .innerJoin(roles, eq(tenantUsers.roleId, roles.id))
            .where(
              and(
                eq(tenantUsers.tenantId, currentTenantId),
                eq(roles.roleKey, 'tenant_admin'),
                sql`${tenantUsers.userId} != ${userId}`
              )
            );
          
          // If this is the only admin, delete the entire tenant
          if (otherAdmins.length === 0) {
            // Get tenant data before deletion (for cleanup operations)
            const tenant = await db
              .select()
              .from(tenants)
              .where(eq(tenants.id, currentTenantId))
              .limit(1);
            
            const tenantData = tenant[0];
            
            // Delete Clerk organization if it exists
            if (tenantData?.clerkOrgId) {
              try {
                await clerkClient.organizations.deleteOrganization(tenantData.clerkOrgId);
                console.log(`Successfully deleted Clerk organization ${tenantData.clerkOrgId}`);
              } catch (clerkOrgError: any) {
                console.error("Error deleting Clerk organization:", clerkOrgError);
                // Continue even if Clerk org deletion fails
              }
            }
            
            // Delete tenant folder from Supabase storage
            try {
              // List all files in the tenant folder
              const { data: files, error: listError } = await supabase.storage
                .from('tenant-storage')
                .list(currentTenantId, {
                  limit: 1000,
                  sortBy: { column: 'name', order: 'asc' }
                });
              
              if (!listError && files && files.length > 0) {
                // Delete all files in the tenant folder
                const filePaths = files.map(file => `${currentTenantId}/${file.name}`);
                const { error: deleteError } = await supabase.storage
                  .from('tenant-storage')
                  .remove(filePaths);
                
                if (deleteError) {
                  console.error("Error deleting tenant files from storage:", deleteError);
                } else {
                  console.log(`Successfully deleted ${filePaths.length} files from tenant folder ${currentTenantId}`);
                }
              }
              
              // Also delete the brand-docs subfolder if it exists
              const { data: brandDocs, error: brandDocsListError } = await supabase.storage
                .from('tenant-storage')
                .list(`${currentTenantId}/brand-docs`, {
                  limit: 1000
                });
              
              if (!brandDocsListError && brandDocs && brandDocs.length > 0) {
                const brandDocPaths = brandDocs.map(file => `${currentTenantId}/brand-docs/${file.name}`);
                const { error: brandDocsDeleteError } = await supabase.storage
                  .from('tenant-storage')
                  .remove(brandDocPaths);
                
                if (brandDocsDeleteError) {
                  console.error("Error deleting brand docs from storage:", brandDocsDeleteError);
                } else {
                  console.log(`Successfully deleted ${brandDocPaths.length} brand documents`);
                }
              }
            } catch (storageError) {
              console.error("Error cleaning up storage:", storageError);
              // Continue even if storage cleanup fails
            }
            
            await db
              .update(users)
              .set({ currentTenantId: null })
              .where(eq(users.currentTenantId, currentTenantId));
            
            await invalidateUserCache(userId);
            // Database cascade deletes will handle:
            // - Social accounts (via tenantId FK)
            // - Posts (via tenantId FK)
            // - Brand profiles (via tenantId FK)
            // - Tenant settings (via tenantId FK)
            // - Tenant users (via tenantId FK)
            // - Social connectors (via tenantId FK)
            // - Tenant social profiles (via tenantId FK)
            // - All related data
            await db.delete(tenants).where(eq(tenants.id, currentTenantId));
          } else {
            // There are other admins, so just remove this user from the tenant
            await db.delete(tenantUsers).where(
              and(
                eq(tenantUsers.tenantId, currentTenantId),
                eq(tenantUsers.userId, userId)
              )
            );
            await db.update(users).set({ currentTenantId: null }).where(eq(users.id, userId));
            await invalidateUserCache(userId);
          }
        } else {
          // Non-admin user: just remove them from the tenant
          await db.delete(tenantUsers).where(
            and(
              eq(tenantUsers.tenantId, currentTenantId),
              eq(tenantUsers.userId, userId)
            )
          );
          await db.update(users).set({ currentTenantId: null }).where(eq(users.id, userId));
          await invalidateUserCache(userId);
        }
      }
      
      // Delete the user record (this cascades to any remaining tenantUsers entries)
      try {
        const deletedUsers = await db.delete(users).where(eq(users.id, userId)).returning();
        console.log(`Successfully deleted database user ${userId}, deleted count: ${deletedUsers.length}`);
      } catch (dbDeleteError: any) {
        console.error("Error deleting user from database:", dbDeleteError);
        throw dbDeleteError; // Re-throw to be caught by outer try-catch
      }
      
      // Delete the user from Clerk
      try {
        await clerkClient.users.deleteUser(userId);
        console.log(`Successfully deleted Clerk user ${userId}`);
      } catch (clerkError: any) {
        console.error("Error deleting Clerk user:", clerkError);
        // Continue even if Clerk deletion fails - database user is already deleted
      }
      
      // Return success
      res.status(200).json({ success: true, message: "Account deleted successfully" });
    } catch (error) {
      console.error("Error deleting account:", error);
      res.status(500).json({ error: "Failed to delete account" });
    }
  });

  // Social account management (protected routes) - updated for multi-tenant
  app.get("/api/social/accounts-legacy", authenticateClerk, async (req, res) => {
    try {
      // Get current user's tenant
      const currentUser = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
      if (!currentUser.length || !currentUser[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      
      const tenantId = currentUser[0].currentTenantId;
      
      // Get all social accounts for this tenant
      const accounts = await db
        .select({
          id: socialAccounts.id,
          platform: socialAccounts.platform,
          accountName: socialAccounts.accountName,
          accountId: socialAccounts.accountId,
          isConnected: socialAccounts.isConnected,
          metadata: socialAccounts.metadata,
          createdAt: socialAccounts.createdAt,
          updatedAt: socialAccounts.updatedAt,
        })
        .from(socialAccounts)
        .where(eq(socialAccounts.tenantId, tenantId));
      
      res.json({ accounts });
    } catch (error) {
      console.error("Database error:", error);
      res.status(500).json({ error: "Failed to fetch social accounts" });
    }
  });

  app.post("/api/social/accounts-legacy", authenticateClerk, async (req, res) => {
    try {
      const accountData = insertSocialAccountSchema.parse(req.body);
      const userId = req.user?.id; // Use authenticated user's ID

      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Get user's tenant for tier limits (already fixed above)
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(404).json({ error: "User must be associated with a tenant" });
      }
      
      const tenant = await db.select().from(tenants).where(eq(tenants.id, user[0].currentTenantId)).limit(1);
      if (!tenant.length) {
        return res.status(404).json({ error: "Tenant not found" });
      }

      const existingAccounts = await db.select().from(socialAccounts)
        .where(and(eq(socialAccounts.tenantId, user[0].currentTenantId), eq(socialAccounts.platform, accountData.platform)));
      const tierLimits = TIER_LIMITS[tenant[0].tier as BillingTier];
      const platformLimit = tierLimits[accountData.platform as SocialPlatform];

      if (platformLimit !== -1 && existingAccounts.length >= platformLimit) {
        return res.status(400).json({ 
          error: `Account limit reached for ${accountData.platform}. Upgrade your plan to add more accounts.` 
        });
      }

      // Create social account with tenant context
      const newAccount = await db.insert(socialAccounts).values({
        tenantId: user[0].currentTenantId,
        userId,
        platform: accountData.platform,
        accountName: accountData.accountName,
        accountId: accountData.accountId,
        accessToken: accountData.accessToken,
        refreshToken: accountData.refreshToken,
        metadata: accountData.metadata,
      }).returning();
      
      const account = newAccount[0];
      const safeAccount = createSafeSocialAccount(account);
      res.json({ account: safeAccount });
    } catch (error) {
      res.status(400).json({ error: "Failed to create social account" });
    }
  });

  app.put("/api/social/accounts-legacy/:id", authenticateClerk, async (req, res) => {
    try {
      const { id } = req.params;
      const updates = updateSocialAccountSchema.parse(req.body);
      const account = await storage.updateSocialAccount(id, updates);
      
      if (!account) {
        return res.status(404).json({ error: "Social account not found" });
      }

      const safeAccount = createSafeSocialAccount(account);
      res.json({ account: safeAccount });
    } catch (error) {
      res.status(500).json({ error: "Failed to update social account" });
    }
  });

  app.delete("/api/social/accounts/:id", authenticateClerk, async (req, res) => {
    try {
      const { id } = req.params;
      const success = await storage.deleteSocialAccount(id);
      
      if (!success) {
        return res.status(404).json({ error: "Social account not found" });
      }

      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete social account" });
    }
  });

  // REAL Frontend-specific endpoints (replacing mock data)
  app.get("/api/social/accounts", authenticateClerkDeferRLS, async (req, res) => {
    try {
      const tenantId = req.user?.tenantId;
      if (!tenantId) {
        return res.json({ accounts: [] });
      }

      const cacheKey = `social_accounts:${tenantId}`;
      const cached = await cacheGet<{ accounts: any[] }>(cacheKey);
      if (cached) {
        return res.json(cached);
      }
      
      await req.ensureRLS!();
      const sharedProfiles = await db.select({
        id: socialProfiles.id,
        platform: socialProfiles.platform,
        profileName: socialProfiles.profileName,
        profileId: socialProfiles.profileId,
        followerCount: socialProfiles.followerCount,
        canPost: tenantSocialProfiles.canPost,
        metadata: socialProfiles.metadata,
      })
      .from(tenantSocialProfiles)
      .innerJoin(socialProfiles, eq(tenantSocialProfiles.profileId, socialProfiles.id))
      .where(eq(tenantSocialProfiles.tenantId, tenantId));
      
      const formattedAccounts = sharedProfiles.map(profile => ({
        id: profile.id,
        platform: profile.platform,
        accountName: profile.profileName,
        accountId: profile.profileId,
        followers: profile.followerCount || 0,
        isConnected: profile.canPost,
        isPrimary: false,
        hasErrors: false,
        metadata: profile.metadata,
      }));
      
      const result = { accounts: formattedAccounts };
      await cacheSet(cacheKey, result, 120);
      res.json(result);
    } catch (error) {
      console.error("Error fetching social accounts:", error);
      res.status(500).json({ error: "Failed to fetch social accounts" });
    }
  });

  // Platform-specific social accounts endpoint for scalability
  app.get("/api/social/accounts/:platform", authenticateClerk, async (req, res) => {
    try {
      const { platform } = req.params;
      
      // Get user's current tenant
      const user = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
      
      if (!user.length || !user[0].currentTenantId) {
        return res.json({ accounts: [] });
      }
      
      const tenantId = user[0].currentTenantId;
      
      // Fetch OLD accounts for specific platform from database
      const legacyAccounts = await db.select({
        id: socialAccounts.id,
        platform: socialAccounts.platform,
        accountName: socialAccounts.accountName,
        metadata: socialAccounts.metadata,
        isConnected: socialAccounts.isConnected, 
        accountId: socialAccounts.accountId,
      })
      .from(socialAccounts)
      .where(and(
        eq(socialAccounts.tenantId, tenantId),
        eq(socialAccounts.platform, platform)
      ));
      
      // Fetch NEW connector-based profiles shared with tenant
      const sharedProfiles = await db.select({
        profileId: socialProfiles.id,
        platform: socialProfiles.platform,
        profileName: socialProfiles.profileName,
        profileHandle: socialProfiles.profileHandle,
        followerCount: socialProfiles.followerCount,
        metadata: socialProfiles.metadata,
        tenantShareId: tenantSocialProfiles.id,
      })
      .from(tenantSocialProfiles)
      .innerJoin(socialProfiles, eq(tenantSocialProfiles.profileId, socialProfiles.id))
      .where(and(
        eq(tenantSocialProfiles.tenantId, tenantId),
        eq(tenantSocialProfiles.isActive, true),
        eq(socialProfiles.platform, platform)
      ));
      
      // Transform legacy accounts to frontend format
      const formattedLegacyAccounts = legacyAccounts.map(account => ({
        id: account.id,
        platform: account.platform,
        accountName: account.accountName,
        accountId: account.accountId,
        followers: (account.metadata as any)?.followerCount || 0,
        isConnected: account.isConnected,
        isPrimary: false,
        hasErrors: false,
        metadata: account.metadata,
        source: 'legacy' as const,
      }));
      
      // Transform connector-based profiles to frontend format
      const formattedConnectorAccounts = sharedProfiles.map(profile => ({
        id: profile.profileId,
        platform: profile.platform,
        accountName: profile.profileName,
        accountId: profile.profileHandle || profile.profileName,
        followers: profile.followerCount || 0,
        isConnected: true,
        isPrimary: false,
        hasErrors: false,
        metadata: profile.metadata,
        source: 'connector' as const,
      }));
      
      // Merge both sources
      const allAccounts = [...formattedLegacyAccounts, ...formattedConnectorAccounts];
      
      res.json({ accounts: allAccounts });
    } catch (error) {
      console.error(`Error fetching ${req.params.platform} accounts:`, error);
      res.status(500).json({ error: `Failed to fetch ${req.params.platform} accounts` });
    }
  });

  app.get("/api/dashboard/all", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user!.id;
      const tenantId = req.user?.tenantId;

      if (!tenantId) {
        return res.json({
          stats: { totalAccounts: 0, scheduledPosts: 0, totalEngagement: 0, monthlyGrowth: 0, recentPosts: [], platformStats: [] },
          setup: { hasConnectedAccount: false, hasBrandProfile: false, hasPosts: false, hasScheduled: false },
          approvalCount: 0,
        });
      }

      const cacheKey = `dashboard_all:${tenantId}`;
      const cached = await cacheGet<any>(cacheKey);
      if (cached) {
        return res.json(cached);
      }

      const [connectedAccounts, allPosts, brandProfile, approvalCount, sharedProfiles] = await Promise.all([
        db.select()
          .from(socialAccounts)
          .where(and(eq(socialAccounts.tenantId, tenantId), eq(socialAccounts.isConnected, true))),
        db.select()
          .from(posts)
          .where(eq(posts.tenantId, tenantId)),
        storage.getBrandProfile(tenantId),
        db.select({ count: sql<number>`count(*)` })
          .from(postApprovals)
          .where(and(eq(postApprovals.tenantId, tenantId), eq(postApprovals.approvalStatus, 'pending_approval'))),
        db.select({ count: sql<number>`count(*)` })
          .from(tenantSocialProfiles)
          .where(and(eq(tenantSocialProfiles.tenantId, tenantId), eq(tenantSocialProfiles.isActive, true))),
      ]);

      const scheduledPosts = allPosts.filter(post => post.status === 'scheduled');
      const recentPosts = allPosts
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 4);

      const platformStats = connectedAccounts.map(account => ({
        platform: account.platform,
        followers: (account.metadata as any)?.followerCount || 0,
        engagement: 0,
        posts: allPosts.filter(post =>
          post.platforms && post.platforms.includes(account.platform) && post.status === 'published'
        ).length,
      }));

      const formattedRecentPosts = recentPosts.map(post => ({
        platform: (post.platforms && post.platforms[0]) as "linkedin" | "twitter" | "instagram" | "facebook" || "linkedin",
        content: post.content.slice(0, 100) + (post.content.length > 100 ? '...' : ''),
        scheduledFor: post.scheduledFor ? new Date(post.scheduledFor).toLocaleString() : 'Posted immediately',
        status: post.status as "scheduled" | "published" | "failed",
        engagement: { likes: 0, shares: 0, comments: 0, views: 0 },
      }));

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const futureScheduled = allPosts.filter(post =>
        post.status === "scheduled" && post.scheduledFor && new Date(post.scheduledFor) > new Date()
      );

      const sharedProfileCount = Number(sharedProfiles[0]?.count || 0);
      const hasConnectedAccount = connectedAccounts.length > 0 || sharedProfileCount > 0;

      const result = {
        stats: {
          totalAccounts: connectedAccounts.length + sharedProfileCount,
          scheduledPosts: scheduledPosts.length,
          totalEngagement: platformStats.reduce((sum, p) => sum + p.followers, 0),
          monthlyGrowth: 0,
          recentPosts: formattedRecentPosts,
          platformStats,
        },
        setup: {
          hasConnectedAccount,
          hasBrandProfile: !!brandProfile,
          hasPosts: allPosts.length > 0,
          hasScheduled: futureScheduled.length > 0,
        },
        approvalCount: Number(approvalCount[0]?.count || 0),
      };

      await cacheSet(cacheKey, result, 60);
      res.json(result);
    } catch (error) {
      console.error("Error fetching dashboard aggregate:", error);
      res.status(500).json({ error: "Failed to fetch dashboard data" });
    }
  });

  // REAL Dashboard stats endpoint 
  app.get("/api/dashboard/stats", authenticateClerk, async (req, res) => {
    try {
      // Get user's current tenant
      const user = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
      
      if (!user.length || !user[0].currentTenantId) {
        return res.json({
          totalAccounts: 0,
          scheduledPosts: 0,
          totalEngagement: 0,
          monthlyGrowth: 0,
          recentPosts: [],
          platformStats: []
        });
      }
      
      const tenantId = user[0].currentTenantId;
      
      // Fetch real statistics from database - FIXED: Use isConnected consistently  
      const connectedAccounts = await db.select()
        .from(socialAccounts)
        .where(and(eq(socialAccounts.tenantId, tenantId), eq(socialAccounts.isConnected, true)));
        
      const allPosts = await db.select()
        .from(posts)
        .where(eq(posts.tenantId, tenantId));
        
      const scheduledPosts = allPosts.filter(post => post.status === 'scheduled');
      const recentPosts = allPosts
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 4);
        
      // Calculate platform stats from connected accounts - FIXED: Use metadata for followers
      const platformStats = connectedAccounts.map(account => ({
        platform: account.platform,
        followers: (account.metadata as any)?.followerCount || 0, // Extract from metadata  
        engagement: 0, // TODO: Calculate real engagement from post metrics
        posts: allPosts.filter(post => 
          post.platforms && post.platforms.includes(account.platform) && post.status === 'published'
        ).length,
      }));
      
      // Format recent posts for frontend
      const formattedRecentPosts = recentPosts.map(post => ({
        platform: (post.platforms && post.platforms[0]) as "linkedin" | "twitter" | "instagram" | "facebook" || "linkedin",
        content: post.content.slice(0, 100) + (post.content.length > 100 ? '...' : ''),
        scheduledFor: post.scheduledFor ? new Date(post.scheduledFor).toLocaleString() : 'Posted immediately',
        status: post.status as "scheduled" | "published" | "failed",
        engagement: {
          likes: 0, // TODO: Get real engagement data
          shares: 0,
          comments: 0,
          views: 0,
        },
      }));
      
      res.json({
        totalAccounts: connectedAccounts.length,
        scheduledPosts: scheduledPosts.length,
        totalEngagement: platformStats.reduce((sum, platform) => sum + platform.followers, 0),
        monthlyGrowth: 0, // TODO: Calculate real growth metrics
        recentPosts: formattedRecentPosts,
        platformStats: platformStats,
      });
    } catch (error) {
      console.error("Error fetching dashboard stats:", error);
      res.status(500).json({ error: "Failed to fetch dashboard statistics" });
    }
  });

  // LinkedIn Posting Endpoints - "Post Now" functionality
  app.post("/api/social/linkedin/post", authenticateClerk, async (req, res) => {
    const { content, accountId, mediaUrls } = req.body;
    
    if (!content || !accountId) {
      return res.status(400).json({ error: "Content and accountId are required" });
    }
    
    try {
      // Get user's current tenant
      const currentUser = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
      if (!currentUser.length || !currentUser[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      
      const tenantId = currentUser[0].currentTenantId;
      
      // Find the LinkedIn account
      const account = await db
        .select()
        .from(socialAccounts)
        .where(and(
          eq(socialAccounts.id, accountId),
          eq(socialAccounts.tenantId, tenantId),
          eq(socialAccounts.platform, "linkedin"),
          eq(socialAccounts.isConnected, true)
        ))
        .limit(1);
        
      if (!account.length) {
        return res.status(404).json({ error: "LinkedIn account not found or not connected" });
      }
      
      // Decrypt the access token and check if it needs refresh
      let accessToken = decryptToken(account[0].accessToken!);
      let currentAccount = account[0];
      
      // CRITICAL: Auto-refresh token if expired or expiring soon
      if (currentAccount.expiresAt && isTokenExpired(currentAccount.expiresAt)) {
        if (!currentAccount.refreshToken) {
          return res.status(401).json({ error: "Access token expired and no refresh token available. Please reconnect your LinkedIn account." });
        }
        
        try {
          console.log(`LinkedIn token expired for account ${currentAccount.accountId}, refreshing...`);
          const decryptedRefreshToken = decryptToken(currentAccount.refreshToken);
          const newTokenData = await refreshLinkedInToken(decryptedRefreshToken);
          
          // Encrypt and update the tokens
          const newEncryptedAccessToken = encryptToken(newTokenData.access_token);
          const newEncryptedRefreshToken = newTokenData.refresh_token ? encryptToken(newTokenData.refresh_token) : currentAccount.refreshToken;
          const newExpiresAt = new Date(Date.now() + (newTokenData.expires_in * 1000));
          
          // Update tokens in database
          await db
            .update(socialAccounts)
            .set({
              accessToken: newEncryptedAccessToken,
              refreshToken: newEncryptedRefreshToken,
              expiresAt: newExpiresAt,
            })
            .where(eq(socialAccounts.id, currentAccount.id));
          
          accessToken = newTokenData.access_token;
          console.log(`LinkedIn token refreshed successfully for account ${currentAccount.accountId}`);
        } catch (refreshError) {
          console.error(`LinkedIn token refresh failed for account ${currentAccount.accountId}:`, refreshError);
          return res.status(401).json({ error: "Failed to refresh LinkedIn access token. Please reconnect your LinkedIn account." });
        }
      }
      
      // Post to LinkedIn with current/refreshed token
      const result = await postToLinkedIn(accessToken, {
        text: content,
        personId: currentAccount.accountId,
        mediaUrls: mediaUrls || [],
      });
      
      // Save the post to database
      const newPosts = await db.insert(posts).values({
        tenantId,
        userId: req.user!.id,
        content,
        mediaUrls: mediaUrls || [],
        platforms: ["linkedin"],
        socialAccountIds: [accountId],
        status: "published",
        publishedAt: new Date(),
        postResults: {
          linkedin: {
            id: result.id,
            url: result.url,
            publishedAt: new Date().toISOString(),
          }
        }
      }).returning();
      
      res.json({
        success: true,
        post: newPosts[0],
        linkedin: result,
      });
    } catch (error) {
      console.error("LinkedIn posting error:", error);
      res.status(500).json({ error: "Failed to post to LinkedIn" });
    }
  });

  // NEW: Profile-based posting endpoint (one post per profile)
  app.post("/api/posts/publish", authenticateClerk, async (req, res) => {
    const { content, profileIds, mediaUrls } = req.body;
    
    if (!content || !profileIds || !Array.isArray(profileIds) || profileIds.length === 0) {
      return res.status(400).json({ error: "Content and profileIds array are required" });
    }
    
    try {
      const userId = req.user!.id;
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      
      const tenantId = user[0].currentTenantId;
      
      // Resolve profiles to connectors
      const { resolved, errors } = await resolveProfilesToConnectors(profileIds, tenantId);
      
      if (resolved.length === 0) {
        return res.status(400).json({ 
          error: "No valid profiles to post to",
          profileErrors: errors
        });
      }
      
      // Check if all profiles are for the same platform (current limitation)
      const platformGroups = groupByPlatform(resolved);
      if (platformGroups.size > 1) {
        return res.status(400).json({ 
          error: "All profiles must be for the same platform in a single post",
          platforms: Array.from(platformGroups.keys())
        });
      }
      
      // Generate batch ID for grouping these posts
      const batchId = crypto.randomUUID();
      
      // Use transaction to ensure all-or-nothing on DB writes
      const result = await db.transaction(async (tx) => {
        const results: any[] = [];
        const createdPosts: any[] = [];
        let successCount = 0;
        
        // Post to each profile individually
        for (const profile of resolved) {
          const platform = profile.platform;
          let postStatus: 'published' | 'failed' = 'failed';
          let postResult: any = null;
          let postError: string | null = null;
          
          try {
            if (platform === 'linkedin') {
              const linkedInResult = await postToLinkedIn(profile.accessToken, {
                text: content,
                personId: profile.profileIdentifier,
                mediaUrls: mediaUrls || [],
              });
              
              postStatus = 'published';
              postResult = {
                postId: linkedInResult.id,
                postUrl: linkedInResult.url,
              };
              successCount++;
            } else {
              // Platform not yet supported
              postError = `Platform ${platform} not yet supported`;
            }
          } catch (error) {
            postError = error instanceof Error ? error.message : 'Unknown error';
          }
          
          // Create individual post record within transaction
          const [newPost] = await tx.insert(posts).values({
            tenantId,
            userId,
            content,
            mediaUrls: mediaUrls || [],
            profileId: profile.profileId,
            platform: platform,
            platforms: [platform], // Legacy field - keep populated
            profileIds: [profile.profileId], // Legacy field - keep populated
            batchId: batchId,
            status: postStatus,
            publishedAt: postStatus === 'published' ? new Date() : null,
            postResults: postResult ? { 
              postId: postResult.postId,
              postUrl: postResult.postUrl,
              publishedAt: new Date().toISOString(),
            } : null,
            lastError: postError,
          }).returning();
          
          createdPosts.push(newPost);
          results.push({
            profileId: profile.profileId,
            platform,
            status: postStatus === 'published' ? 'success' : 'failed',
            postId: postResult?.postId,
            postUrl: postResult?.postUrl,
            error: postError,
          });
        }
        
        return { results, createdPosts, successCount };
      });
      
      // Determine overall status
      let overallStatus: 'published' | 'failed' | 'partial' = 'failed';
      if (result.successCount === resolved.length) {
        overallStatus = 'published';
      } else if (result.successCount > 0) {
        overallStatus = 'partial';
      }
      
      res.json({
        success: result.successCount > 0,
        status: overallStatus,
        batchId,
        posts: result.createdPosts,
        results: result.results,
        profileErrors: errors.length > 0 ? errors : undefined,
      });
    } catch (error) {
      console.error("Profile-based posting error:", error);
      res.status(500).json({ error: "Failed to publish post" });
    }
  });

  // Post management
  // GET /api/posts - Fetch all posts for current user's tenant with optional owner filter
  app.get("/api/posts", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Get user's current tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      
      const tenantId = user[0].currentTenantId;
      const { owner } = req.query;

      const page = Math.max(1, parseInt(req.query.page as string) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
      const offset = (page - 1) * limit;

      const conditions = [eq(posts.tenantId, tenantId)];
      
      if (owner === 'my') {
        conditions.push(eq(posts.userId, userId));
      }

      const whereClause = and(...conditions);

      const [countResult, allPosts] = await Promise.all([
        db.select({ count: sql<number>`count(*)` }).from(posts).where(whereClause),
        db.select().from(posts).where(whereClause).orderBy(sql`${posts.createdAt} DESC`).limit(limit).offset(offset),
      ]);

      const total = Number(countResult[0]?.count || 0);

      res.json({ posts: allPosts, total, page, limit, totalPages: Math.ceil(total / limit) });
    } catch (error) {
      console.error("Error fetching posts:", error);
      res.status(500).json({ error: "Failed to fetch posts" });
    }
  });

  app.get("/api/posts/:userId", authenticateClerk, authorizeUser, async (req, res) => {
    try {
      const { userId } = req.params;
      // Get user's current tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;
      const posts = await storage.getPosts(tenantId, userId);
      res.json({ posts });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch posts" });
    }
  });

  app.get("/api/posts/:userId/scheduled", authenticateClerk, authorizeUser, async (req, res) => {
    try {
      const { userId } = req.params;
      // Get user's current tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;
      const posts = await storage.getScheduledPosts(tenantId, userId);
      res.json({ posts });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch scheduled posts" });
    }
  });

  app.post("/api/posts", authenticateClerk, async (req, res) => {
    const { content, profileIds, scheduledFor, mediaUrls, clientRequestId } = req.body;
    
    if (!content || !profileIds || !Array.isArray(profileIds) || profileIds.length === 0) {
      return res.status(400).json({ error: "Content and profileIds array are required" });
    }
    
    if (!clientRequestId) {
      return res.status(400).json({ error: "clientRequestId is required for idempotency" });
    }
    
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Check tier limits and get tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(404).json({ error: "User must be associated with a tenant" });
      }
      
      const tenantId = user[0].currentTenantId;
      
      // Check for existing posts with same clientRequestId (idempotency)
      // Since we append profileId to clientRequestId, check for posts that start with the base clientRequestId
      const existingBatch = await db
        .select()
        .from(posts)
        .where(
          and(
            eq(posts.tenantId, tenantId),
            sql`${posts.clientRequestId} LIKE ${clientRequestId + '-%'}`
          )
        );
      
      if (existingBatch.length > 0) {
        // Return existing posts - request already processed
        return res.json({
          success: true,
          batchId: existingBatch[0].batchId,
          posts: existingBatch,
          idempotent: true,
        });
      }
      
      const tenant = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      if (!tenant.length) {
        return res.status(404).json({ error: "Tenant not found" });
      }

      const allTenantPosts = await db.select().from(posts).where(eq(posts.tenantId, tenantId));
      const tierLimits = TIER_LIMITS[tenant[0].tier as BillingTier];

      // Calculate new post count (existing + number of profiles we're posting to)
      const newPostCount = allTenantPosts.length + profileIds.length;
      if (tierLimits.maxPosts !== -1 && newPostCount > tierLimits.maxPosts) {
        return res.status(400).json({ 
          error: `Post limit reached. Upgrade your plan to create more posts.` 
        });
      }

      // Resolve profiles to connectors
      const { resolved, errors } = await resolveProfilesToConnectors(profileIds, tenantId);
      
      if (resolved.length === 0) {
        return res.status(400).json({ 
          error: "No valid profiles to post to",
          profileErrors: errors
        });
      }

      // Generate batch ID for grouping these posts
      const batchId = crypto.randomUUID();
      
      // Determine status: 'scheduled' if scheduledFor is provided, otherwise 'draft'
      const status = scheduledFor ? 'scheduled' : 'draft';
      
      // Use transaction to create posts
      const result = await db.transaction(async (tx) => {
        const createdPosts: any[] = [];
        
        for (const profile of resolved) {
          const [newPost] = await tx.insert(posts).values({
            tenantId,
            userId,
            content,
            mediaUrls: mediaUrls || [],
            profileId: profile.profileId,
            platform: profile.platform,
            platforms: [profile.platform], // Legacy field - keep populated
            profileIds: [profile.profileId], // Legacy field - keep populated
            batchId: batchId,
            status: status,
            scheduledFor: scheduledFor ? new Date(scheduledFor) : null,
            clientRequestId: `${clientRequestId}-${profile.profileId}`, // Make unique per profile
          }).returning();
          
          createdPosts.push(newPost);
        }
        
        return { createdPosts };
      });
      
      res.json({ 
        success: true,
        batchId,
        posts: result.createdPosts,
        profileErrors: errors.length > 0 ? errors : undefined,
      });
    } catch (error) {
      console.error("Post creation error:", error);
      res.status(400).json({ error: "Failed to create post" });
    }
  });

  app.put("/api/posts/:id", authenticateClerk, async (req, res) => {
    try {
      const { id } = req.params;
      const updates = updatePostSchema.parse(req.body);
      const post = await storage.updatePost(id, updates);
      
      if (!post) {
        return res.status(404).json({ error: "Post not found" });
      }

      res.json({ post });
    } catch (error) {
      res.status(500).json({ error: "Failed to update post" });
    }
  });

  app.delete("/api/posts/:id", authenticateClerk, async (req, res) => {
    try {
      const { id } = req.params;
      const success = await storage.deletePost(id);
      
      if (!success) {
        return res.status(404).json({ error: "Post not found" });
      }

      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete post" });
    }
  });

  // Convert completed AI content request to posts
  app.post("/api/posts/create-from-request/:requestId", authenticateClerk, async (req, res) => {
    try {
      const { requestId } = req.params;
      const userId = req.user?.id;
      
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Get user's current tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(404).json({ error: "User must be associated with a tenant" });
      }
      
      const tenantId = user[0].currentTenantId;

      // Fetch content request
      const contentRequest = await db
        .select()
        .from(contentRequests)
        .where(eq(contentRequests.id, requestId))
        .limit(1);

      if (!contentRequest.length) {
        return res.status(404).json({ error: "Content request not found" });
      }

      const request = contentRequest[0];

      // Verify tenant isolation
      if (request.tenantId !== tenantId) {
        return res.status(403).json({ error: "Access denied - content request belongs to different tenant" });
      }

      // Verify status is completed
      if (request.status !== 'completed') {
        return res.status(400).json({ 
          error: `Content request must be in 'completed' status. Current status: ${request.status}` 
        });
      }

      // Validate contentData exists
      if (!request.contentData) {
        return res.status(400).json({ error: "Content request has no generated content" });
      }

      // Get tenant's auto-approve setting
      const tenant = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!tenant.length) {
        return res.status(404).json({ error: "Tenant not found" });
      }

      const autoApprove = tenant[0].autoApproveAIPosts;

      // Normalize contentData to array format
      const contentData = request.contentData as any;
      
      // Extract profileIds from the original request's criteriaJson
      const criteriaJson = request.criteriaJson as any;
      const originalProfileIds: string[] = criteriaJson?.profileIds || [];
      const originalScheduledFor = criteriaJson?.scheduledFor;
      
      let postsToCreate: Array<{
        content: string;
        mediaUrls?: string[];
        scheduledFor?: string | Date;
        profileId?: string;
        profileIds?: string[];
        platform?: string;
      }> = [];

      // Handle single vs batch requests
      if (request.requestType === 'batch' && Array.isArray(contentData)) {
        // Merge original profileIds into each content item
        postsToCreate = contentData.map((item: any) => ({
          ...item,
          profileIds: item.profileIds || originalProfileIds,
          scheduledFor: item.scheduledFor || originalScheduledFor,
        }));
      } else if (request.requestType === 'single') {
        // Single request - contentData should be an object
        postsToCreate = [{
          content: contentData.text || contentData.content || '',
          mediaUrls: contentData.mediaUrls || [],
          scheduledFor: contentData.scheduledFor || originalScheduledFor,
          profileId: contentData.profileId,
          profileIds: contentData.profileIds || originalProfileIds,
          platform: contentData.platform,
        }];
      } else {
        return res.status(400).json({ 
          error: "Invalid content data format",
          details: "Expected array for batch or object for single request"
        });
      }

      // Validate we have content to create
      if (postsToCreate.length === 0) {
        return res.status(400).json({ error: "No posts to create from content data" });
      }

      // Validate required fields in content data
      for (const postData of postsToCreate) {
        if (!postData.content || !postData.content.trim()) {
          return res.status(400).json({ 
            error: "Invalid content data: content is required and cannot be empty"
          });
        }
      }

      // Generate batch ID for grouping
      const batchId = crypto.randomUUID();

      if (autoApprove) {
        // AUTO-APPROVE: Create posts directly
        const result = await db.transaction(async (tx) => {
          const createdPosts: any[] = [];
          
          for (const postData of postsToCreate) {
            // Use profileIds array if available, otherwise fall back to single profileId
            const profileIdsToUse = postData.profileIds && postData.profileIds.length > 0 
              ? postData.profileIds 
              : (postData.profileId ? [postData.profileId] : null);
            
            const [newPost] = await tx.insert(posts).values({
              tenantId,
              userId: request.userId, // Use original requester
              content: postData.content.trim(),
              mediaUrls: postData.mediaUrls || [],
              profileId: postData.profileId || (profileIdsToUse?.[0] || null), // Legacy single profile
              platform: postData.platform || null,
              platforms: postData.platform ? [postData.platform] : null,
              profileIds: profileIdsToUse, // Use the properly resolved profileIds
              batchId: batchId,
              status: 'scheduled', // Auto-approved posts are scheduled
              approvalStatus: 'approved', // Mark as approved
              contentRequestId: request.id,
              scheduledFor: postData.scheduledFor ? new Date(postData.scheduledFor) : null,
            }).returning();
            
            createdPosts.push(newPost);
          }
          
          // Update content request to mark as approved within transaction
          await tx
            .update(contentRequests)
            .set({ 
              status: 'approved',
              generatedPostIds: createdPosts.map(p => p.id),
              batchId: batchId,
              updatedAt: new Date()
            })
            .where(eq(contentRequests.id, request.id));
          
          return { createdPosts };
        });

        broadcastContentRequestUpdate(tenantId, {
          requestId: request.id,
          batchId: request.batchId ?? null,
          status: 'approved',
        });

        return res.json({
          success: true,
          autoApproved: true,
          created: {
            posts: result.createdPosts.length,
            approvals: 0
          },
          batchId,
          posts: result.createdPosts
        });
      } else {
        // MANUAL APPROVAL: Create post_approvals entries
        const result = await db.transaction(async (tx) => {
          const createdApprovals: any[] = [];
          
          for (const postData of postsToCreate) {
            // Use profileIds array if available, otherwise fall back to single profileId
            const profileIdsToUse = postData.profileIds && postData.profileIds.length > 0 
              ? postData.profileIds 
              : (postData.profileId ? [postData.profileId] : null);
            
            const [newApproval] = await tx.insert(postApprovals).values({
              tenantId,
              userId: request.userId, // Use original requester
              content: postData.content.trim(),
              mediaUrls: postData.mediaUrls || [],
              profileId: postData.profileId || (profileIdsToUse?.[0] || null), // Legacy single profile
              profileIds: profileIdsToUse, // Multiple profiles
              platform: postData.platform || null,
              scheduledFor: postData.scheduledFor ? new Date(postData.scheduledFor) : null,
              approvalStatus: 'pending_approval',
              contentRequestId: request.id,
              batchId: batchId,
            }).returning();
            
            createdApprovals.push(newApproval);
          }
          
          // Update content request status within transaction
          await tx
            .update(contentRequests)
            .set({ 
              status: 'pending_approval',
              batchId: batchId,
              updatedAt: new Date()
            })
            .where(eq(contentRequests.id, request.id));
          
          return { createdApprovals };
        });

        broadcastContentRequestUpdate(tenantId, {
          requestId: request.id,
          batchId: request.batchId ?? null,
          status: 'pending_approval',
        });

        return res.json({
          success: true,
          autoApproved: false,
          created: {
            posts: 0,
            approvals: result.createdApprovals.length
          },
          batchId,
          approvals: result.createdApprovals
        });
      }
    } catch (error) {
      console.error("Error creating posts from content request:", error);
      res.status(500).json({ 
        error: "Failed to create posts from content request",
        details: error instanceof Error ? error.message : String(error)
      });
    }
  });

  // Post Approval Management Endpoints
  
  // GET /api/post-approvals - List all post approvals for tenant
  app.get("/api/post-approvals", authenticateClerk, async (req, res) => {
    try {
      const { status } = req.query;
      
      const tenantId = req.user?.tenantId;
      if (!tenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const page = Math.max(1, parseInt(req.query.page as string) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
      const offset = (page - 1) * limit;
      
      const whereConditions = status && typeof status === 'string'
        ? and(
            eq(postApprovals.tenantId, tenantId),
            eq(postApprovals.approvalStatus, status)
          )
        : eq(postApprovals.tenantId, tenantId);

      const [totalResult, rawApprovals] = await Promise.all([
        db.select({ count: sql<number>`count(*)` }).from(postApprovals).where(whereConditions),
        db
          .select({
            approval: postApprovals,
            user: users,
            profile: socialProfiles,
          })
          .from(postApprovals)
          .leftJoin(users, eq(postApprovals.userId, users.id))
          .leftJoin(socialProfiles, eq(postApprovals.profileId, socialProfiles.id))
          .where(whereConditions)
          .orderBy(sql`${postApprovals.createdAt} DESC`)
          .limit(limit)
          .offset(offset),
      ]);

      const total = Number(totalResult[0]?.count || 0);
      
      const allProfileIds = rawApprovals
        .flatMap(a => a.approval.profileIds || [])
        .filter((id, idx, arr) => arr.indexOf(id) === idx);
      
      let profilesMap: Record<string, typeof socialProfiles.$inferSelect> = {};
      if (allProfileIds.length > 0) {
        const profiles = await db
          .select()
          .from(socialProfiles)
          .where(sql`${socialProfiles.id} = ANY(ARRAY[${sql.join(allProfileIds.map(id => sql`${id}::uuid`), sql`, `)}])`);
        profilesMap = Object.fromEntries(profiles.map(p => [p.id, p]));
      }
      
      const approvals = rawApprovals.map(a => ({
        ...a,
        profiles: (a.approval.profileIds || []).map(id => profilesMap[id]).filter(Boolean),
      }));
      
      let pendingCount = 0;
      if (status === 'pending_approval') {
        pendingCount = total;
      } else {
        const countResult = await db
          .select({ count: sql<number>`count(*)` })
          .from(postApprovals)
          .where(and(
            eq(postApprovals.tenantId, tenantId),
            eq(postApprovals.approvalStatus, 'pending_approval')
          ));
        pendingCount = Number(countResult[0]?.count || 0);
      }
      
      res.json({ approvals, pendingCount, total, page, limit, totalPages: Math.ceil(total / limit) });
    } catch (error) {
      console.error("Error fetching post approvals:", error);
      res.status(500).json({ error: "Failed to fetch post approvals" });
    }
  });

  // GET /api/post-approvals/count - Lightweight pending count endpoint for sidebar
  app.get("/api/post-approvals/count", authenticateClerkDeferRLS, async (req, res) => {
    try {
      const tenantId = req.user?.tenantId;
      if (!tenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const cacheKey = `approval_count:${tenantId}`;
      const cached = await cacheGet<{ count: number }>(cacheKey);
      if (cached) {
        return res.json(cached);
      }
      
      await req.ensureRLS!();
      const countResult = await db
        .select({ count: sql<number>`count(*)` })
        .from(postApprovals)
        .where(and(
          eq(postApprovals.tenantId, tenantId),
          eq(postApprovals.approvalStatus, 'pending_approval')
        ));
      
      const result = { count: Number(countResult[0]?.count || 0) };
      await cacheSet(cacheKey, result, 30);
      res.json(result);
    } catch (error) {
      console.error("Error fetching pending approval count:", error);
      res.status(500).json({ error: "Failed to fetch pending count" });
    }
  });

  // GET /api/post-approvals/:id - Get single approval
  app.get("/api/post-approvals/:id", authenticateClerk, async (req, res) => {
    try {
      const { id } = req.params;
      
      // Get current tenant
      const user = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;
      
      // Fetch approval with tenant isolation
      const approval = await db
        .select({
          approval: postApprovals,
          user: users,
          profile: socialProfiles,
        })
        .from(postApprovals)
        .leftJoin(users, eq(postApprovals.userId, users.id))
        .leftJoin(socialProfiles, eq(postApprovals.profileId, socialProfiles.id))
        .where(
          and(
            eq(postApprovals.id, id),
            eq(postApprovals.tenantId, tenantId)
          )
        )
        .limit(1);
      
      if (!approval.length) {
        return res.status(404).json({ error: "Approval not found" });
      }
      
      res.json({ approval: approval[0] });
    } catch (error) {
      console.error("Error fetching post approval:", error);
      res.status(500).json({ error: "Failed to fetch post approval" });
    }
  });

  // PATCH /api/post-approvals/:id/approve - Approve post
  app.patch("/api/post-approvals/:id/approve", authenticateClerk, async (req, res) => {
    try {
      const { id } = req.params;
      
      // Get current tenant
      const user = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;
      
      // Fetch approval with tenant isolation
      const approval = await db
        .select()
        .from(postApprovals)
        .where(
          and(
            eq(postApprovals.id, id),
            eq(postApprovals.tenantId, tenantId)
          )
        )
        .limit(1);
      
      if (!approval.length) {
        return res.status(404).json({ error: "Approval not found" });
      }
      
      const approvalData = approval[0];
      
      // Determine which profiles to create posts for
      // Use profileIds array if available, otherwise fall back to single profileId
      const targetProfileIds: string[] = [];
      if (approvalData.profileIds && approvalData.profileIds.length > 0) {
        targetProfileIds.push(...approvalData.profileIds);
      } else if (approvalData.profileId) {
        targetProfileIds.push(approvalData.profileId);
      }
      
      if (targetProfileIds.length === 0) {
        return res.status(400).json({ error: "No profiles selected for this approval" });
      }
      
      // Fetch profile details to get platform for each profile
      const profiles = await db
        .select()
        .from(socialProfiles)
        .where(inArray(socialProfiles.id, targetProfileIds));
      
      if (profiles.length === 0) {
        return res.status(400).json({ error: "Selected profiles not found" });
      }
      
      // Create a post for each selected profile
      const createdPosts = [];
      const postBatchId = approvalData.batchId || crypto.randomUUID();
      
      for (const profile of profiles) {
        const newPost = await db.insert(posts).values({
          tenantId,
          userId: approvalData.userId,
          content: approvalData.content,
          mediaUrls: approvalData.mediaUrls,
          profileId: profile.id,
          platform: profile.platform,
          scheduledFor: approvalData.scheduledFor,
          status: approvalData.scheduledFor ? 'scheduled' : 'draft',
          approvalStatus: 'approved',
          contentRequestId: approvalData.contentRequestId,
          batchId: postBatchId,
        }).returning();
        
        createdPosts.push(newPost[0]);
      }
      
      // Update approval status
      await db
        .update(postApprovals)
        .set({
          approvalStatus: 'approved',
          approverId: req.user!.id,
          approvedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(postApprovals.id, id));
      
      await cacheDel(`approval_count:${tenantId}`, `dashboard:${tenantId}`);

      res.json({ 
        success: true, 
        posts: createdPosts,
        postCount: createdPosts.length,
        message: `${createdPosts.length} post(s) approved and created successfully`
      });
    } catch (error) {
      console.error("Error approving post:", error);
      res.status(500).json({ error: "Failed to approve post" });
    }
  });

  // PATCH /api/post-approvals/:id/reject - Reject post
  app.patch("/api/post-approvals/:id/reject", authenticateClerk, async (req, res) => {
    try {
      const { id } = req.params;
      const { reason } = req.body;
      
      if (!reason || typeof reason !== 'string') {
        return res.status(400).json({ error: "Rejection reason is required" });
      }
      
      // Get current tenant
      const user = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;
      
      // Verify approval exists and belongs to tenant
      const approval = await db
        .select()
        .from(postApprovals)
        .where(
          and(
            eq(postApprovals.id, id),
            eq(postApprovals.tenantId, tenantId)
          )
        )
        .limit(1);
      
      if (!approval.length) {
        return res.status(404).json({ error: "Approval not found" });
      }
      
      // Update approval status
      await db
        .update(postApprovals)
        .set({
          approvalStatus: 'rejected',
          rejectionReason: reason,
          approverId: req.user!.id,
          updatedAt: new Date(),
        })
        .where(eq(postApprovals.id, id));
      
      await cacheDel(`approval_count:${tenantId}`, `dashboard:${tenantId}`);

      res.json({ 
        success: true,
        message: "Post rejected successfully"
      });
    } catch (error) {
      console.error("Error rejecting post:", error);
      res.status(500).json({ error: "Failed to reject post" });
    }
  });

  // PATCH /api/post-approvals/:id - Edit approval content
  app.patch("/api/post-approvals/:id", authenticateClerk, async (req, res) => {
    try {
      const { id } = req.params;
      const { content, mediaUrls, scheduledFor, profileId, profileIds } = req.body;
      
      // Get current tenant
      const user = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;
      
      // Verify approval exists and belongs to tenant
      const approval = await db
        .select()
        .from(postApprovals)
        .where(
          and(
            eq(postApprovals.id, id),
            eq(postApprovals.tenantId, tenantId)
          )
        )
        .limit(1);
      
      if (!approval.length) {
        return res.status(404).json({ error: "Approval not found" });
      }
      
      // Build update object
      const updates: any = {
        updatedAt: new Date(),
        approvalStatus: 'pending_approval', // Keep as pending after edit
      };
      
      if (content !== undefined) updates.content = content;
      if (mediaUrls !== undefined) updates.mediaUrls = mediaUrls;
      if (scheduledFor !== undefined) {
        updates.scheduledFor = scheduledFor ? new Date(scheduledFor) : null;
      }
      // Support both single profileId (legacy) and profileIds array
      if (profileIds !== undefined && Array.isArray(profileIds)) {
        updates.profileIds = profileIds;
        // Also set first profile as primary for display
        updates.profileId = profileIds.length > 0 ? profileIds[0] : null;
      } else if (profileId !== undefined) {
        updates.profileId = profileId;
        updates.profileIds = profileId ? [profileId] : [];
      }
      
      // Update approval
      const updatedApproval = await db
        .update(postApprovals)
        .set(updates)
        .where(eq(postApprovals.id, id))
        .returning();
      
      res.json({ 
        success: true,
        approval: updatedApproval[0],
        message: "Approval updated successfully"
      });
    } catch (error) {
      console.error("Error updating approval:", error);
      res.status(500).json({ error: "Failed to update approval" });
    }
  });

  // POST /api/post-approvals/bulk-delete - Delete multiple approvals in one request
  app.post("/api/post-approvals/bulk-delete", authenticateClerk, async (req, res) => {
    try {
      const { approvalIds } = req.body;
      
      if (!Array.isArray(approvalIds) || approvalIds.length === 0) {
        return res.status(400).json({ error: "approvalIds must be a non-empty array" });
      }
      
      // Get current tenant
      const user = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;
      
      // Delete all approvals that belong to this tenant in a single query
      const result = await db
        .delete(postApprovals)
        .where(
          and(
            inArray(postApprovals.id, approvalIds),
            eq(postApprovals.tenantId, tenantId)
          )
        )
        .returning({ id: postApprovals.id });
      
      await cacheDel(`approval_count:${tenantId}`, `dashboard:${tenantId}`);

      res.json({ 
        success: true,
        deletedCount: result.length,
        message: `Successfully deleted ${result.length} approval(s)`
      });
    } catch (error) {
      console.error("Error bulk deleting approvals:", error);
      res.status(500).json({ error: "Failed to delete approvals" });
    }
  });

  // DELETE /api/post-approvals/:id - Delete approval
  app.delete("/api/post-approvals/:id", authenticateClerk, async (req, res) => {
    try {
      const { id } = req.params;
      
      // Get current tenant
      const user = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;
      
      // Verify approval exists and belongs to tenant
      const approval = await db
        .select()
        .from(postApprovals)
        .where(
          and(
            eq(postApprovals.id, id),
            eq(postApprovals.tenantId, tenantId)
          )
        )
        .limit(1);
      
      if (!approval.length) {
        return res.status(404).json({ error: "Approval not found" });
      }
      
      await db.delete(postApprovals).where(eq(postApprovals.id, id));
      
      await cacheDel(`approval_count:${tenantId}`, `dashboard:${tenantId}`);

      res.json({ 
        success: true,
        message: "Approval deleted successfully"
      });
    } catch (error) {
      console.error("Error deleting approval:", error);
      res.status(500).json({ error: "Failed to delete approval" });
    }
  });

  // Notification Management Endpoints

  // GET /api/notifications/stream - SSE stream for real-time notifications
  // Uses query param ?token= since EventSource API doesn't support custom headers
  app.get("/api/notifications/stream", async (req, res) => {
    try {
      const token = req.query.token as string;
      if (!token) {
        return res.status(401).json({ error: "Token required" });
      }

      const { verifyToken } = await import('@clerk/backend');
      const payload = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY! });
      if (!payload || !payload.sub) {
        return res.status(403).json({ error: "Invalid token" });
      }

      const dbUser = await db.select().from(users).where(eq(users.id, payload.sub)).limit(1);
      if (!dbUser.length || !dbUser[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const tenantId = dbUser[0].currentTenantId;
      const userId = dbUser[0].id;
      const connectionId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
      });

      res.write(`data: ${JSON.stringify({ type: 'connected', connectionId })}\n\n`);

      addSSEClient(res, userId, tenantId, connectionId);

      req.on('close', () => {});
    } catch (error) {
      console.error("Error setting up SSE stream:", error);
      if (!res.headersSent) {
        res.status(500).json({ error: "Failed to establish notification stream" });
      }
    }
  });
  
  // GET /api/notifications - List all notifications for user
  app.get("/api/notifications", authenticateClerkDeferRLS, async (req, res) => {
    try {
      const { unreadOnly } = req.query;
      const tenantId = req.user?.tenantId;
      const userId = req.user!.id;

      if (!tenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const cacheKey = `notifications:${userId}:${unreadOnly === 'true' ? 'unread' : 'all'}`;
      const cached = await cacheGet<{ notifications: any[] }>(cacheKey);
      if (cached) {
        return res.json(cached);
      }
      
      await req.ensureRLS!();
      const notifs = await storage.getNotifications(tenantId, userId, unreadOnly === 'true');
      
      const result = { notifications: notifs };
      await cacheSet(cacheKey, result, 30);
      res.json(result);
    } catch (error) {
      console.error("Error fetching notifications:", error);
      res.status(500).json({ error: "Failed to fetch notifications" });
    }
  });

  // PATCH /api/notifications/:id/read - Mark notification as read
  app.patch("/api/notifications/:id/read", authenticateClerk, async (req, res) => {
    try {
      const { id } = req.params;
      
      const notification = await storage.markNotificationAsRead(id);
      
      if (!notification) {
        return res.status(404).json({ error: "Notification not found" });
      }

      const userId = req.user!.id;
      await cacheDel(`notifications:${userId}:all`, `notifications:${userId}:unread`);
      
      res.json({ 
        success: true,
        notification,
        message: "Notification marked as read"
      });
    } catch (error) {
      console.error("Error marking notification as read:", error);
      res.status(500).json({ error: "Failed to mark notification as read" });
    }
  });

  // DELETE /api/notifications/:id - Delete notification
  app.delete("/api/notifications/:id", authenticateClerk, async (req, res) => {
    try {
      const { id } = req.params;
      
      const success = await storage.deleteNotification(id);
      
      if (!success) {
        return res.status(404).json({ error: "Notification not found" });
      }

      const userId = req.user!.id;
      await cacheDel(`notifications:${userId}:all`, `notifications:${userId}:unread`);
      
      res.json({ 
        success: true,
        message: "Notification deleted successfully"
      });
    } catch (error) {
      console.error("Error deleting notification:", error);
      res.status(500).json({ error: "Failed to delete notification" });
    }
  });

  // Billing and subscription management
  app.post("/api/billing/create-checkout-session", authenticateClerk, async (req, res) => {
    try {
      const { tier, priceId } = req.body;
      const userId = req.user?.id;
      
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }
      
      // Validate tier and priceId mapping (security)
      const validTierPrices = {
        'basic': ['price_1S1sbnF0ZEMt3ZfqG4L76bek'], // SEED
        'premium': ['price_1S1seZF0ZEMt3ZfqtqFdlsIQ'], // GROW  
        'enterprise': ['price_1S1shGF0ZEMt3ZfqsCycpOcp'] // FARM
      };
      
      if (!tier || !validTierPrices[tier as keyof typeof validTierPrices]?.includes(priceId)) {
        return res.status(400).json({ error: "Invalid tier or price combination" });
      }
      
      // Get user and tenant for billing
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(404).json({ error: "User must be associated with a tenant" });
      }
      
      const tenant = await db.select().from(tenants).where(eq(tenants.id, user[0].currentTenantId)).limit(1);
      if (!tenant.length) {
        return res.status(404).json({ error: "Tenant not found" });
      }
      
      const userData = user[0];
      const tenantData = tenant[0];

      // Get Stripe client from connector
      const stripe = await getUncachableStripeClient();

      // Create or retrieve Stripe customer (tenant-level)
      let customerId = tenantData.stripeCustomerId;
      if (!customerId) {
        const customer = await stripe.customers.create({
          email: userData.email,
          name: tenantData.name,
          metadata: { 
            userId: userData.id,
            tenantId: tenantData.id 
          },
        });
        customerId = customer.id;
        await db.update(tenants).set({ stripeCustomerId: customerId, updatedAt: new Date() }).where(eq(tenants.id, tenantData.id));
      }

      // Create checkout session
      const session = await stripe.checkout.sessions.create({
        customer: customerId,
        payment_method_types: ['card'],
        line_items: [{
          price: priceId,
          quantity: 1,
        }],
        mode: 'subscription',
        success_url: `${process.env.APP_BASE_URL || 'http://localhost:5000'}/billing?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${process.env.APP_BASE_URL || 'http://localhost:5000'}/billing`,
        metadata: {
          userId,
          tier,
        },
      });

      res.json({ sessionId: session.id });
    } catch (error) {
      console.error('Error creating checkout session:', error);
      res.status(500).json({ error: "Failed to create checkout session" });
    }
  });

  app.get("/api/billing/subscription/:userId", authenticateClerk, authorizeUser, async (req, res) => {
    try {
      const { userId } = req.params;
      // Get user's current tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;
      const subscription = await storage.getSubscription(tenantId);
      res.json({ subscription });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch subscription" });
    }
  });

  // Analytics endpoints
  app.get("/api/analytics/dashboard/:userId", authenticateClerk, authorizeUser, async (req, res) => {
    try {
      const { userId } = req.params;
      
      // Get user's current tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;
      
      // Get user's social accounts and posts for analytics
      const socialAccounts = await storage.getSocialAccounts(tenantId, userId);
      const posts = await storage.getPosts(tenantId, userId);
      const scheduledPosts = await storage.getScheduledPosts(tenantId, userId);

      // Mock analytics data - in real app, this would come from platform APIs
      const stats = {
        totalAccounts: socialAccounts.length,
        scheduledPosts: scheduledPosts.length,
        totalEngagement: Math.floor(Math.random() * 50000) + 10000,
        monthlyGrowth: Math.floor(Math.random() * 30) + 5,
        recentPosts: posts.slice(0, 5).map(post => ({
          platform: (post.platforms && post.platforms[0]) || 'linkedin',
          content: post.content,
          scheduledFor: post.scheduledFor ? new Date(post.scheduledFor).toLocaleDateString() : 'Published',
          status: post.status,
          engagement: post.engagement || {
            likes: Math.floor(Math.random() * 500),
            shares: Math.floor(Math.random() * 100),
            comments: Math.floor(Math.random() * 50),
            views: Math.floor(Math.random() * 5000),
          },
        })),
        platformStats: ['linkedin', 'twitter', 'instagram', 'facebook'].map(platform => ({
          platform,
          followers: Math.floor(Math.random() * 20000) + 1000,
          engagement: Math.floor(Math.random() * 100) + 20,
          posts: posts.filter(p => p.platforms && p.platforms.includes(platform)).length,
        })),
      };

      res.json({ stats });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch analytics" });
    }
  });

  // User profile and onboarding
  app.put("/api/users/:id/onboarding", authenticateClerk, async (req, res) => {
    try {
      const { id } = req.params;
      
      // Ensure user can only update their own profile
      if (req.user?.id !== id) {
        return res.status(403).json({ error: "Access denied - insufficient permissions" });
      }
      const { companyName, industry, companySize, description } = req.body;
      
      // Get user and tenant for updating company info
      const user = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(404).json({ error: "User must be associated with a tenant" });
      }
      
      // Update tenant with company information
      const tenantUpdates: any = {};
      if (companyName !== undefined) tenantUpdates.name = companyName;
      if (industry !== undefined) tenantUpdates.industry = industry;
      if (companySize !== undefined) tenantUpdates.companySize = companySize;
      if (description !== undefined) tenantUpdates.description = description;
      
      if (Object.keys(tenantUpdates).length > 0) {
        await db.update(tenants).set({ ...tenantUpdates, updatedAt: new Date() })
          .where(eq(tenants.id, user[0].currentTenantId));
      }
      
      // Get updated user and tenant data
      const tenant = await db.select().from(tenants).where(eq(tenants.id, user[0].currentTenantId)).limit(1);
      const tenantData = tenant.length > 0 ? tenant[0] : null;
      
      const responseUser = {
        id: user[0].id,
        email: user[0].email,
        firstName: user[0].firstName,
        lastName: user[0].lastName,
        companyName: tenantData?.name || null,
        industry: tenantData?.industry || null,
        companySize: tenantData?.companySize || null,
        description: tenantData?.description || null,
        tier: tenantData?.tier || 'basic'
      };

      res.json({ user: responseUser });
    } catch (error) {
      res.status(500).json({ error: "Failed to update user profile" });
    }
  });

  app.get("/api/users/:id", authenticateClerk, async (req, res) => {
    try {
      const { id } = req.params;
      
      // Ensure user can only access their own profile
      if (req.user?.id !== id) {
        return res.status(403).json({ error: "Access denied - insufficient permissions" });
      }
      // Get user and tenant data
      const user = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!user.length) {
        return res.status(404).json({ error: "User not found" });
      }
      
      const userData = user[0];
      
      // Get tenant data if user has a current tenant
      let tenantData = null;
      if (userData.currentTenantId) {
        const tenant = await db.select().from(tenants).where(eq(tenants.id, userData.currentTenantId)).limit(1);
        if (tenant.length > 0) {
          tenantData = tenant[0];
        }
      }

      // Send safe user response (Clerk handles passwords)
      const safeUser = {
        id: userData.id,
        email: userData.email,
        firstName: userData.firstName,
        lastName: userData.lastName,
        companyName: tenantData?.name || null,
        industry: tenantData?.industry || null,
        companySize: tenantData?.companySize || null,
        description: tenantData?.description || null,
        tier: tenantData?.tier || 'basic'
      };
      res.json({ user: safeUser });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch user" });
    }
  });

  app.get("/api/calendar/all", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      const tenantId = req.user?.tenantId;
      if (!userId || !tenantId) {
        return res.json({
          stats: { scheduledPosts: 0, todaysPosts: 0, thisWeekPosts: 0, draftPosts: 0 },
          upcoming: [],
          suggestions: [],
          bestPostingDays: [],
        });
      }

      const allPosts = await db.select().from(posts).where(eq(posts.tenantId, tenantId));

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const weekStart = new Date(today);
      weekStart.setDate(today.getDate() - today.getDay());
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekStart.getDate() + 7);

      const scheduledPosts = allPosts.filter(post =>
        post.status === "scheduled" && post.scheduledFor && new Date(post.scheduledFor) > new Date()
      ).length;
      const todaysPosts = allPosts.filter(post =>
        post.scheduledFor && new Date(post.scheduledFor) >= today && new Date(post.scheduledFor) < tomorrow
      ).length;
      const thisWeekPosts = allPosts.filter(post =>
        post.scheduledFor && new Date(post.scheduledFor) >= weekStart && new Date(post.scheduledFor) < weekEnd
      ).length;
      const draftPosts = allPosts.filter(post => post.status === "draft").length;

      const futurePosts = allPosts
        .filter(post => post.status === "scheduled" && post.scheduledFor && new Date(post.scheduledFor) > new Date());
      const batchMap = new Map<string, typeof futurePosts>();
      for (const post of futurePosts) {
        const key = post.batchId || post.id;
        if (!batchMap.has(key)) batchMap.set(key, []);
        batchMap.get(key)!.push(post);
      }
      const upcoming = Array.from(batchMap.values())
        .map(batch => {
          const firstPost = batch[0];
          return {
            id: firstPost.batchId || firstPost.id,
            batchId: firstPost.batchId,
            content: firstPost.content.substring(0, 100) + (firstPost.content.length > 100 ? '...' : ''),
            platforms: batch.map(p => p.platform).filter(Boolean) as string[],
            profileIds: batch.map(p => p.profileId).filter(Boolean) as string[],
            scheduledFor: firstPost.scheduledFor,
            status: firstPost.status,
            postCount: batch.length,
          };
        })
        .sort((a, b) => new Date(a.scheduledFor!).getTime() - new Date(b.scheduledFor!).getTime())
        .slice(0, 10);

      let insightsData: any = { suggestions: [], bestPostingDays: [], bestPostingTimes: [], topPerformingContentTypes: [], platformRecommendations: [] };
      try {
        const { generateCalendarSuggestions } = await import('./services/calendarSuggestions');
        insightsData = await generateCalendarSuggestions(tenantId);
      } catch (e) {
        // Suggestions are optional
      }

      res.json({
        stats: { scheduledPosts, todaysPosts, thisWeekPosts, draftPosts },
        upcoming,
        insights: insightsData,
      });
    } catch (error) {
      console.error("Error fetching calendar aggregate:", error);
      res.status(500).json({ error: "Failed to fetch calendar data" });
    }
  });

  // Calendar API endpoints
  app.get("/api/calendar/stats", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Get user's tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;

      // Calculate date ranges
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      
      const weekStart = new Date(today);
      weekStart.setDate(today.getDate() - today.getDay());
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekStart.getDate() + 7);

      // Get post counts by status and date
      const allPosts = await db.select().from(posts).where(eq(posts.tenantId, tenantId));

      const scheduledPosts = allPosts.filter(post => 
        post.status === "scheduled" && post.scheduledFor && new Date(post.scheduledFor) > new Date()
      ).length;

      const todaysPosts = allPosts.filter(post => 
        post.scheduledFor && 
        new Date(post.scheduledFor) >= today && 
        new Date(post.scheduledFor) < tomorrow
      ).length;

      const thisWeekPosts = allPosts.filter(post => 
        post.scheduledFor && 
        new Date(post.scheduledFor) >= weekStart && 
        new Date(post.scheduledFor) < weekEnd
      ).length;

      const draftPosts = allPosts.filter(post => post.status === "draft").length;

      res.json({
        scheduledPosts,
        todaysPosts,
        thisWeekPosts,
        draftPosts
      });
    } catch (error) {
      console.error("Error fetching calendar stats:", error);
      res.status(500).json({ error: "Failed to fetch calendar stats" });
    }
  });

  app.get("/api/calendar/upcoming", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Get user's tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;

      // Get upcoming scheduled posts
      const upcomingPosts = await db
        .select()
        .from(posts)
        .where(and(
          eq(posts.tenantId, tenantId),
          eq(posts.status, "scheduled")
        ));

      // Filter by future scheduled date and group by batchId
      const futurePosts = upcomingPosts
        .filter(post => post.scheduledFor && new Date(post.scheduledFor) > new Date());
      
      // Group posts by batchId (or use individual posts if no batchId)
      const batchMap = new Map<string, typeof futurePosts>();
      
      for (const post of futurePosts) {
        const key = post.batchId || post.id; // Use batchId or fallback to individual post id
        if (!batchMap.has(key)) {
          batchMap.set(key, []);
        }
        batchMap.get(key)!.push(post);
      }
      
      // Convert batches to response format
      const upcoming = Array.from(batchMap.values())
        .map(batch => {
          const firstPost = batch[0];
          return {
            id: firstPost.batchId || firstPost.id,
            batchId: firstPost.batchId,
            content: firstPost.content.substring(0, 100) + (firstPost.content.length > 100 ? '...' : ''),
            platforms: batch.map(p => p.platform).filter(Boolean) as string[], // Collect platforms from batch
            profileIds: batch.map(p => p.profileId).filter(Boolean) as string[], // Include profile IDs
            scheduledFor: firstPost.scheduledFor,
            status: firstPost.status,
            postCount: batch.length, // How many profiles this batch posts to
          };
        })
        .sort((a, b) => new Date(a.scheduledFor!).getTime() - new Date(b.scheduledFor!).getTime())
        .slice(0, 10); // Limit to next 10 batches

      res.json({ upcoming });
    } catch (error) {
      console.error("Error fetching upcoming posts:", error);
      res.status(500).json({ error: "Failed to fetch upcoming posts" });
    }
  });

  // Analytics API endpoints
  app.get("/api/analytics/overview", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Get user's tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;

      // Get published posts with engagement data
      const publishedPosts = await db
        .select()
        .from(posts)
        .where(and(
          eq(posts.tenantId, tenantId),
          eq(posts.status, "published")
        ));

      // Calculate metrics from engagement data
      let totalReach = 0;
      let totalEngagement = 0;
      let totalComments = 0;
      let totalShares = 0;

      publishedPosts.forEach(post => {
        if (post.engagement && typeof post.engagement === 'object') {
          const engagement = post.engagement as any;
          totalReach += engagement.views || engagement.reach || 0;
          totalEngagement += (engagement.likes || 0) + (engagement.reactions || 0);
          totalComments += engagement.comments || 0;
          totalShares += engagement.shares || engagement.reposts || 0;
        }
      });

      res.json({
        totalReach,
        totalEngagement,
        totalComments,
        totalShares,
        totalPublishedPosts: publishedPosts.length
      });
    } catch (error) {
      console.error("Error fetching analytics overview:", error);
      res.status(500).json({ error: "Failed to fetch analytics overview" });
    }
  });

  app.get("/api/analytics/top-posts", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Get user's tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;

      // Get published posts with engagement data
      const publishedPosts = await db
        .select()
        .from(posts)
        .where(and(
          eq(posts.tenantId, tenantId),
          eq(posts.status, "published")
        ));

      // Sort posts by engagement score (likes + comments + shares)
      const topPosts = publishedPosts
        .filter(post => post.engagement)
        .map(post => {
          const engagement = post.engagement as any;
          const engagementScore = (engagement?.likes || 0) + 
                                  (engagement?.comments || 0) + 
                                  (engagement?.shares || 0) +
                                  (engagement?.reactions || 0) +
                                  (engagement?.reposts || 0);
          return {
            id: post.id,
            content: post.content.substring(0, 150) + (post.content.length > 150 ? '...' : ''),
            platforms: post.platforms,
            publishedAt: post.publishedAt,
            engagement: engagement,
            engagementScore
          };
        })
        .sort((a, b) => b.engagementScore - a.engagementScore)
        .slice(0, 5);

      res.json({ topPosts });
    } catch (error) {
      console.error("Error fetching top posts:", error);
      res.status(500).json({ error: "Failed to fetch top posts" });
    }
  });

  app.get("/api/analytics/platform-performance", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Get user's tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;

      // Get published posts with engagement data
      const publishedPosts = await db
        .select()
        .from(posts)
        .where(and(
          eq(posts.tenantId, tenantId),
          eq(posts.status, "published")
        ));

      // Calculate platform performance
      const platformStats = ['linkedin', 'twitter', 'instagram', 'facebook'].map(platform => {
        const platformPosts = publishedPosts.filter(post => 
          post.platforms && post.platforms.includes(platform)
        );
        
        let totalEngagement = 0;
        platformPosts.forEach(post => {
          if (post.engagement && typeof post.engagement === 'object') {
            const engagement = post.engagement as any;
            totalEngagement += (engagement.likes || 0) + 
                              (engagement.comments || 0) + 
                              (engagement.shares || 0) +
                              (engagement.reactions || 0) +
                              (engagement.reposts || 0);
          }
        });

        return {
          platform,
          postsCount: platformPosts.length,
          totalEngagement,
          averageEngagement: platformPosts.length > 0 ? Math.round(totalEngagement / platformPosts.length) : 0
        };
      });

      res.json({ platformStats });
    } catch (error) {
      console.error("Error fetching platform performance:", error);
      res.status(500).json({ error: "Failed to fetch platform performance" });
    }
  });

  // Calculate performance scores for posts
  app.post("/api/analytics/calculate-performance", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      const { postIds, recalculateAll } = req.body;

      // Get user's tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;

      // Get tenant for industry benchmark
      const tenant = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      if (!tenant.length) {
        return res.status(404).json({ error: "Tenant not found" });
      }

      const industryBenchmark = getIndustryBenchmark(tenant[0].industry);

      // Determine which posts to process
      let postsToProcess;
      if (recalculateAll) {
        // Get all published posts for tenant
        postsToProcess = await db
          .select()
          .from(posts)
          .where(and(
            eq(posts.tenantId, tenantId),
            eq(posts.status, "published")
          ));
      } else if (postIds && Array.isArray(postIds)) {
        // Get specific posts by IDs
        postsToProcess = await db
          .select()
          .from(posts)
          .where(and(
            eq(posts.tenantId, tenantId),
            inArray(posts.id, postIds)
          ));
      } else {
        return res.status(400).json({ error: "Must provide postIds array or recalculateAll flag" });
      }

      // Calculate performance for each post
      const results = [];
      for (const post of postsToProcess) {
        try {
          // Calculate performance score
          const performanceScore = calculatePerformanceScore(post, industryBenchmark);
          
          // Extract topics
          const topicsExtracted = extractTopics(post.content);
          
          // Determine content type
          const contentType = determineContentType(post.content);
          
          // Calculate engagement rate
          const engagement = post.engagement as any;
          let engagementRate = 0;
          if (engagement?.impressions && engagement.impressions > 0) {
            const totalEngagement = 
              (engagement.engagement?.likes || 0) +
              (engagement.engagement?.comments || 0) +
              (engagement.engagement?.shares || 0);
            engagementRate = totalEngagement / engagement.impressions;
          }

          // Update post with calculated metrics
          await db.update(posts)
            .set({
              performanceScore: performanceScore.toString(),
              engagementRate: engagementRate.toString(),
              topicsExtracted,
              industryTag: tenant[0].industry,
              contentType,
              updatedAt: new Date(),
            })
            .where(eq(posts.id, post.id));

          results.push({
            postId: post.id,
            performanceScore,
            engagementRate,
            topicsExtracted,
            contentType,
            success: true
          });
        } catch (error: any) {
          results.push({
            postId: post.id,
            success: false,
            error: error.message
          });
        }
      }

      res.json({
        message: `Processed ${results.length} posts`,
        results,
        successCount: results.filter(r => r.success).length,
        failureCount: results.filter(r => !r.success).length
      });
    } catch (error) {
      console.error("Error calculating performance:", error);
      res.status(500).json({ error: "Failed to calculate performance" });
    }
  });

  // ============================================================================
  // AI LEARNING API ENDPOINTS (for n8n context-aware generation)
  // ============================================================================

  // Get learning context for AI content generation
  app.get("/api/ai/learning/context", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      const { industry, topics, platform } = req.query;

      // Get user's tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;

      // Get tenant details
      const tenant = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      if (!tenant.length) {
        return res.status(404).json({ error: "Tenant not found" });
      }

      const tenantIndustry = industry as string || tenant[0].industry || 'default';
      const requestedTopics = topics ? (Array.isArray(topics) ? topics : [topics]) : [];

      // Get tenant's own post history (only if opted in to AI learning)
      let tenantPosts: Post[] = [];
      let tenantTopPosts: Post[] = [];
      let tenantBottomPosts: Post[] = [];
      let avgEngagement = 0;

      if (tenant[0].shareDataForAILearning) {
        const tenantConditions = [
          eq(posts.tenantId, tenantId),
          eq(posts.status, "published"),
          sql`${posts.performanceScore} IS NOT NULL`
        ];

        if (platform) {
          tenantConditions.push(eq(posts.platform, platform as string));
        }

        tenantPosts = await db
          .select()
          .from(posts)
          .where(and(...tenantConditions))
          .limit(50);

        // Calculate tenant stats
        tenantTopPosts = tenantPosts
          .filter(p => p.performanceScore)
          .sort((a, b) => {
            const scoreA = parseFloat(a.performanceScore as string || '0');
            const scoreB = parseFloat(b.performanceScore as string || '0');
            return scoreB - scoreA;
          })
          .slice(0, 5);

        tenantBottomPosts = tenantPosts
          .filter(p => p.performanceScore)
          .sort((a, b) => {
            const scoreA = parseFloat(a.performanceScore as string || '0');
            const scoreB = parseFloat(b.performanceScore as string || '0');
            return scoreA - scoreB;
          })
          .slice(0, 5);

        avgEngagement = tenantPosts.length > 0
          ? tenantPosts.reduce((sum, p) => sum + parseFloat(p.engagementRate as string || '0'), 0) / tenantPosts.length
          : 0;
      }

      // Get cross-tenant insights (only from tenants that opted in)
      const sharedTenants = await db
        .select()
        .from(tenants)
        .where(eq(tenants.shareDataForAILearning, true));

      const sharedTenantIds = sharedTenants.map(t => t.id);

      let crossTenantPosts: Post[] = [];
      if (sharedTenantIds.length > 0) {
        const crossTenantConditions = [
          inArray(posts.tenantId, sharedTenantIds),
          eq(posts.status, "published"),
          sql`${posts.performanceScore} IS NOT NULL`
        ];

        if (tenantIndustry) {
          crossTenantConditions.push(eq(posts.industryTag, tenantIndustry));
        }

        crossTenantPosts = await db
          .select()
          .from(posts)
          .where(and(...crossTenantConditions))
          .limit(100);
      }

      // Anonymize cross-tenant posts
      const anonymizedCrossTenant = anonymizePosts(crossTenantPosts);

      // Extract patterns from cross-tenant data
      const crossTenantPatterns = extractContentPatterns(crossTenantPosts);

      // Calculate industry benchmarks
      const industryAvgEngagement = crossTenantPosts.length > 0
        ? crossTenantPosts.reduce((sum, p) => sum + parseFloat(p.engagementRate as string || '0'), 0) / crossTenantPosts.length
        : 0;

      // Identify best topics from cross-tenant data
      const topicPerformance: { [key: string]: { count: number; totalScore: number } } = {};
      crossTenantPosts.forEach(post => {
        if (post.topicsExtracted && post.performanceScore) {
          const score = parseFloat(post.performanceScore as string);
          post.topicsExtracted.forEach(topic => {
            if (!topicPerformance[topic]) {
              topicPerformance[topic] = { count: 0, totalScore: 0 };
            }
            topicPerformance[topic].count++;
            topicPerformance[topic].totalScore += score;
          });
        }
      });

      const bestTopics = Object.entries(topicPerformance)
        .map(([topic, data]) => ({
          topic,
          avgScore: data.totalScore / data.count,
          count: data.count
        }))
        .sort((a, b) => b.avgScore - a.avgScore)
        .slice(0, 10);

      res.json({
        tenantHistory: {
          topPosts: tenantTopPosts.map(p => ({
            content: p.content.substring(0, 200),
            performanceScore: parseFloat(p.performanceScore as string || '0'),
            topics: p.topicsExtracted,
            contentType: p.contentType
          })),
          bottomPosts: tenantBottomPosts.map(p => ({
            content: p.content.substring(0, 200),
            performanceScore: parseFloat(p.performanceScore as string || '0'),
            topics: p.topicsExtracted,
            contentType: p.contentType
          })),
          averageEngagement: avgEngagement,
          bestTopics: tenantPosts
            .filter(p => p.topicsExtracted && p.performanceScore)
            .flatMap(p => p.topicsExtracted || [])
            .reduce((acc: { [key: string]: number }, topic) => {
              acc[topic] = (acc[topic] || 0) + 1;
              return acc;
            }, {}),
        },
        industryBenchmarks: {
          avgEngagementRate: industryAvgEngagement,
          topPerformingPatterns: crossTenantPatterns,
          exampleWinners: anonymizedCrossTenant
            .sort((a, b) => (b.performanceScore || 0) - (a.performanceScore || 0))
            .slice(0, 5)
            .map(p => ({
              content: p.content.substring(0, 200),
              score: p.performanceScore,
              pattern: p.contentType
            })),
          bestTopics
        },
        sampleSize: {
          tenant: tenantPosts.length,
          crossTenant: crossTenantPosts.length,
          sharedTenants: sharedTenantIds.length
        }
      });
    } catch (error) {
      console.error("Error fetching learning context:", error);
      res.status(500).json({ error: "Failed to fetch learning context" });
    }
  });

  // Get top performing posts (filtered)
  app.get("/api/ai/learning/top-performers", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      const { industry, platform, topic, minScore = '70', limit = '10' } = req.query;

      // Get user's tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      // Get tenants that shared data for AI learning
      const sharedTenants = await db
        .select()
        .from(tenants)
        .where(eq(tenants.shareDataForAILearning, true));

      const sharedTenantIds = sharedTenants.map(t => t.id);

      // Only query posts from tenants that opted in
      if (sharedTenantIds.length === 0) {
        return res.json({ posts: [] });
      }

      // Build query conditions
      const conditions = [
        inArray(posts.tenantId, sharedTenantIds),
        eq(posts.status, "published"),
        sql`${posts.performanceScore}::decimal >= ${parseFloat(minScore as string)}`
      ];

      if (industry) {
        conditions.push(eq(posts.industryTag, industry as string));
      }

      if (platform) {
        conditions.push(eq(posts.platform, platform as string));
      }

      // Get top performers
      const topPosts = await db
        .select()
        .from(posts)
        .where(and(...conditions))
        .orderBy(sql`${posts.performanceScore}::decimal DESC`)
        .limit(parseInt(limit as string));

      // Filter by topic if provided
      let filteredPosts = topPosts;
      if (topic) {
        filteredPosts = topPosts.filter(p => 
          p.topicsExtracted?.includes(topic as string)
        );
      }

      // Anonymize posts before returning
      const anonymizedPosts = anonymizePosts(filteredPosts);

      res.json({
        posts: anonymizedPosts.map(post => ({
          content: post.content.substring(0, 200),
          performanceScore: post.performanceScore || 0,
          engagement: post.engagement,
          topics: post.topics,
          platform: post.platform,
          contentType: post.contentType,
          publishedAt: post.publishedAt,
          isAnonymized: true
        }))
      });
    } catch (error) {
      console.error("Error fetching top performers:", error);
      res.status(500).json({ error: "Failed to fetch top performers" });
    }
  });

  // Get industry insights and patterns
  app.get("/api/ai/learning/insights", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      const { industry, platform } = req.query;

      // Get tenants that shared data for AI learning
      const sharedTenants = await db
        .select()
        .from(tenants)
        .where(eq(tenants.shareDataForAILearning, true));

      const sharedTenantIds = sharedTenants.map(t => t.id);

      // Only analyze posts from tenants that opted in
      if (sharedTenantIds.length === 0) {
        return res.json({
          insights: [],
          benchmarks: {
            avgImpressions: 0,
            avgEngagementRate: 0,
            avgScore: 0,
            topDecileScore: 0
          },
          patterns: {},
          sampleSize: 0
        });
      }

      // Get posts for analysis
      const conditions = [
        inArray(posts.tenantId, sharedTenantIds),
        eq(posts.status, "published")
      ];

      if (industry) {
        conditions.push(eq(posts.industryTag, industry as string));
      }

      if (platform) {
        conditions.push(eq(posts.platform, platform as string));
      }

      const relevantPosts = await db
        .select()
        .from(posts)
        .where(and(...conditions))
        .limit(500);

      // Extract patterns
      const patterns = extractContentPatterns(relevantPosts);

      // Calculate benchmarks
      const validPosts = relevantPosts.filter(p => p.performanceScore && p.engagement);
      const avgImpressions = validPosts.length > 0
        ? validPosts.reduce((sum, p) => {
            const eng = p.engagement as any;
            return sum + (eng?.impressions || 0);
          }, 0) / validPosts.length
        : 0;

      const avgEngagementRate = validPosts.length > 0
        ? validPosts.reduce((sum, p) => sum + parseFloat(p.engagementRate as string || '0'), 0) / validPosts.length
        : 0;

      const avgScore = validPosts.length > 0
        ? validPosts.reduce((sum, p) => sum + parseFloat(p.performanceScore as string || '0'), 0) / validPosts.length
        : 0;

      // Top 10% threshold
      const sortedScores = validPosts
        .map(p => parseFloat(p.performanceScore as string || '0'))
        .sort((a, b) => b - a);
      const topDecileIndex = Math.floor(sortedScores.length * 0.1);
      const topDecileScore = sortedScores[topDecileIndex] || 0;

      // Generate insights
      const insights = [];

      if (patterns.hasQuestion.avgScore > avgScore * 1.2) {
        insights.push(`Posts with questions get ${Math.round((patterns.hasQuestion.avgScore / avgScore - 1) * 100)}% more engagement`);
      }

      if (patterns.hasNumbers.avgScore > avgScore * 1.2) {
        insights.push(`Posts with numbers/stats get ${Math.round((patterns.hasNumbers.avgScore / avgScore - 1) * 100)}% more engagement`);
      }

      if (patterns.optimalLength) {
        insights.push(`Optimal length: ${patterns.optimalLength.min}-${patterns.optimalLength.max} characters`);
      }

      res.json({
        industry: industry || 'all',
        platform: platform || 'all',
        insights,
        benchmarks: {
          avgImpressions: Math.round(avgImpressions),
          avgEngagementRate: parseFloat(avgEngagementRate.toFixed(4)),
          avgPerformanceScore: parseFloat(avgScore.toFixed(2)),
          topDecileScore: parseFloat(topDecileScore.toFixed(2))
        },
        patterns,
        sampleSize: relevantPosts.length
      });
    } catch (error) {
      console.error("Error fetching insights:", error);
      res.status(500).json({ error: "Failed to fetch insights" });
    }
  });

  // ============================================================================
  // CALENDAR SUGGESTIONS API ENDPOINTS
  // ============================================================================

  // Get AI-powered calendar suggestions based on past performance
  app.get("/api/calendar/suggestions", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Get user's tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;

      // Import the calendar suggestions service
      const { generateCalendarSuggestions } = await import('./services/calendarSuggestions');
      
      // Generate suggestions
      const insights = await generateCalendarSuggestions(tenantId);
      
      res.json(insights);
    } catch (error) {
      console.error("Error generating calendar suggestions:", error);
      res.status(500).json({ error: "Failed to generate calendar suggestions" });
    }
  });

  // ============================================================================
  // AI CONTENT GENERATION API ENDPOINTS (n8n Integration)
  // ============================================================================

  // Helper function to create notification
  async function createNotification(
    tenantId: string,
    userId: string,
    type: string,
    title: string,
    message: string,
    metadata?: any
  ): Promise<void> {
    try {
      await storage.createNotification({
        tenantId,
        userId,
        type,
        title,
        message,
        metadata,
      });

      await cacheDel(`notifications:${userId}:all`, `notifications:${userId}:unread`);
      broadcastNotification(tenantId, userId, { type, title, message, metadata });
    } catch (error) {
      console.error('Error creating notification:', error);
    }
  }

  async function callN8nWebhookAsync(webhookUrl: string, payload: any, requestId: string, tenantId?: string, userId?: string): Promise<void> {
    await enqueueWebhookJob({
      type: 'single',
      webhookUrl,
      payload,
      requestId,
      tenantId: tenantId || '',
      userId: userId || '',
    });
  }

  async function callN8nBatchWebhookAsync(
    webhookUrl: string,
    batchId: string,
    requests: Array<{ requestId: string; scheduledFor: Date; tenantId: string; userId: string; criteria: any }>,
    tenantId: string,
    userId: string,
    autoApproveAIPosts: boolean
  ): Promise<void> {
    const payload = {
      requestType: 'batch',
      batchId,
      totalRequests: requests.length,
      autoApproveAIPosts,
      requests: requests.map(r => ({
        requestId: r.requestId,
        scheduledFor: r.scheduledFor,
        tenantId: r.tenantId,
        userId: r.userId,
        criteria: r.criteria,
      })),
    };

    await enqueueWebhookJob({
      type: 'batch',
      webhookUrl,
      payload,
      requestId: batchId,
      batchId,
      batchRequestIds: requests.map(r => r.requestId),
      tenantId,
      userId,
    });

    await createNotification(
      tenantId,
      userId,
      'batch_started',
      'Batch Scheduling Started',
      `Started generating ${requests.length} AI posts for your scheduled dates.`,
      { batchId, totalRequests: requests.length }
    );
  }

  // Generate single post with AI
  app.post("/api/ai/generate-post", authenticateClerk, rateLimitByTenant('ai'), async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Validate request body
      const validationResult = generateSinglePostSchema.safeParse(req.body);
      if (!validationResult.success) {
        return res.status(400).json({ 
          error: "Invalid request data", 
          details: validationResult.error.flatten().fieldErrors 
        });
      }
      const { topics, tone, targetAudience, additionalContext } = validationResult.data;

      // Get user's tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;

      // Get tenant details for context
      const tenant = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      if (!tenant.length) {
        return res.status(404).json({ error: "Tenant not found" });
      }

      // Fetch brand profile for the tenant
      const brandProfileResult = await db.select().from(brandProfiles).where(eq(brandProfiles.tenantId, tenantId)).limit(1);
      const brandProfile = brandProfileResult[0] || null;

      // Create content request record
      const contentRequest = await storage.createContentRequest({
        tenantId,
        userId,
        requestType: "single",
        postsCount: 1,
        criteriaJson: {
          topics: topics || brandProfile?.topics || [],
          tone: tone || brandProfile?.toneTraits?.[0] || "professional",
          targetAudience: targetAudience || brandProfile?.targetAudience || "",
          additionalContext: additionalContext || brandProfile?.additionalContext || "",
          // Full brand profile context for AI
          brandProfile: brandProfile ? {
            brandVoiceSummary: brandProfile.brandVoiceSummary,
            toneTraits: brandProfile.toneTraits,
            brandKeywords: brandProfile.brandKeywords,
            brandExamples: brandProfile.brandExamples,
            industries: brandProfile.industries,
            topics: brandProfile.topics,
            targetAudience: brandProfile.targetAudience,
            communicationGoals: brandProfile.communicationGoals,
            additionalContext: brandProfile.additionalContext,
            websiteUrl: brandProfile.websiteUrl,
          } : null,
          userContext: {
            companyName: tenant[0].name,
            industry: tenant[0].industry,
            companySize: tenant[0].companySize,
            description: tenant[0].description,
          },
        },
        status: "pending",
      });

      broadcastContentRequestUpdate(tenantId, {
        requestId: contentRequest.id,
        batchId: null,
        status: 'pending',
      });

      // Call n8n webhook asynchronously (fire-and-forget)
      const n8nWebhookUrl = process.env.N8N_WEBHOOK_GENERATE_SINGLE_POST;
      
      console.log(`[AI Generation] Request ${contentRequest.id} - Webhook URL configured: ${!!n8nWebhookUrl}`);
      
      if (n8nWebhookUrl) {
        console.log(`[AI Generation] Calling n8n webhook for request ${contentRequest.id}`);
        // Fire-and-forget: Call webhook async without waiting
        // n8n will write directly to Supabase contentRequests table
        callN8nWebhookAsync(n8nWebhookUrl, {
          requestId: contentRequest.id,
          tenantId,
          userId,
          criteria: contentRequest.criteriaJson,
        }, contentRequest.id).catch(err => {
          console.error(`[AI Generation] Async webhook call failed for request ${contentRequest.id}:`, err);
        });
      } else {
        console.warn(`[AI Generation] N8N_WEBHOOK_GENERATE_SINGLE_POST not configured - request ${contentRequest.id} will remain pending`);
      }

      // Return immediately with pending status
      res.json({
        requestId: contentRequest.id,
        status: "pending",
        message: n8nWebhookUrl 
          ? "AI generation request submitted. Poll /api/content/requests/:id for status."
          : "Request created. Configure N8N_WEBHOOK_GENERATE_SINGLE_POST to enable klouter.ai generation.",
      });
    } catch (error) {
      console.error("Error generating klouter.ai post:", error);
      res.status(500).json({ error: "Failed to generate klouter.ai post" });
    }
  });

  // Generate multiple posts with AI (batch)
  app.post("/api/ai/generate-posts", authenticateClerk, rateLimitByTenant('ai'), async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Validate request body
      const validationResult = generateBatchPostsSchema.safeParse(req.body);
      if (!validationResult.success) {
        return res.status(400).json({ 
          error: "Invalid request data", 
          details: validationResult.error.flatten().fieldErrors 
        });
      }
      const { postsCount, timeframe, topics, tone, targetAudience, additionalContext } = validationResult.data;

      // Get user's tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;

      // Get tenant details for context
      const tenant = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      if (!tenant.length) {
        return res.status(404).json({ error: "Tenant not found" });
      }

      // Fetch brand profile for the tenant
      const brandProfileResult = await db.select().from(brandProfiles).where(eq(brandProfiles.tenantId, tenantId)).limit(1);
      const brandProfile = brandProfileResult[0] || null;

      // Create content request record
      const contentRequest = await storage.createContentRequest({
        tenantId,
        userId,
        requestType: "batch",
        postsCount,
        criteriaJson: {
          timeframe: timeframe || "week",
          topics: topics || brandProfile?.topics || [],
          tone: tone || brandProfile?.toneTraits?.[0] || "professional",
          targetAudience: targetAudience || brandProfile?.targetAudience || "",
          additionalContext: additionalContext || brandProfile?.additionalContext || "",
          // Full brand profile context for AI
          brandProfile: brandProfile ? {
            brandVoiceSummary: brandProfile.brandVoiceSummary,
            toneTraits: brandProfile.toneTraits,
            brandKeywords: brandProfile.brandKeywords,
            brandExamples: brandProfile.brandExamples,
            industries: brandProfile.industries,
            topics: brandProfile.topics,
            targetAudience: brandProfile.targetAudience,
            communicationGoals: brandProfile.communicationGoals,
            additionalContext: brandProfile.additionalContext,
            websiteUrl: brandProfile.websiteUrl,
          } : null,
          userContext: {
            companyName: tenant[0].name,
            industry: tenant[0].industry,
            companySize: tenant[0].companySize,
            description: tenant[0].description,
          },
        },
        status: "pending",
      });

      broadcastContentRequestUpdate(tenantId, {
        requestId: contentRequest.id,
        batchId: null,
        status: 'pending',
        totalCount: postsCount,
      });

      // Call n8n webhook asynchronously (fire-and-forget)
      const n8nWebhookUrl = process.env.N8N_WEBHOOK_GENERATE_BATCH_POSTS;
      
      if (n8nWebhookUrl) {
        // Fire-and-forget: Call webhook async without waiting
        // n8n will write directly to Supabase contentRequests table
        callN8nWebhookAsync(n8nWebhookUrl, {
          requestId: contentRequest.id,
          tenantId,
          userId,
          postsCount,
          criteria: contentRequest.criteriaJson,
        }, contentRequest.id).catch(err => {
          console.error('Async webhook call failed:', err);
        });
      }

      // Return immediately with pending status
      res.json({
        requestId: contentRequest.id,
        status: "pending",
        message: n8nWebhookUrl 
          ? "AI generation request submitted. Poll /api/content/requests/:id for status."
          : "Request created. Configure N8N_WEBHOOK_GENERATE_BATCH_POSTS to enable AI generation.",
      });
    } catch (error) {
      console.error("Error generating AI posts:", error);
      res.status(500).json({ error: "Failed to generate klouter.ai posts" });
    }
  });

  // Schedule batch posts with specific dates
  app.post("/api/posts/schedule-batch", authenticateClerk, rateLimitByTenant('ai'), async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      const { dates, postsPerDate, profileIds } = req.body;

      if (!Array.isArray(dates) || dates.length === 0) {
        return res.status(400).json({ error: "Dates array is required and must not be empty" });
      }

      if (!postsPerDate || postsPerDate < 1 || postsPerDate > 10) {
        return res.status(400).json({ error: "postsPerDate must be between 1 and 10" });
      }

      if (!Array.isArray(profileIds) || profileIds.length === 0) {
        return res.status(400).json({ error: "profileIds array is required and must not be empty" });
      }

      // Get user's tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;

      // Get tenant details for context
      const tenant = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      if (!tenant.length) {
        return res.status(404).json({ error: "Tenant not found" });
      }

      // Fetch brand profile for the tenant
      const brandProfileResult = await db.select().from(brandProfiles).where(eq(brandProfiles.tenantId, tenantId)).limit(1);
      const brandProfile = brandProfileResult[0] || null;

      // Generate unique batchId using crypto.randomUUID()
      const batchId = crypto.randomUUID();

      // Create content requests for each date * postsPerDate
      const contentRequests: Array<{
        requestId: string;
        scheduledFor: Date;
        tenantId: string;
        userId: string;
        criteria: any;
      }> = [];

      for (const dateStr of dates) {
        const scheduledDate = new Date(dateStr);
        
        for (let i = 0; i < postsPerDate; i++) {
          const contentRequest = await storage.createContentRequest({
            tenantId,
            userId,
            requestType: "batch",
            postsCount: 1,
            batchId,
            criteriaJson: {
              scheduledFor: scheduledDate.toISOString(),
              profileIds,
              // Use brand profile data if available, fallback to defaults
              topics: brandProfile?.topics || [],
              tone: brandProfile?.toneTraits?.[0] || "professional",
              targetAudience: brandProfile?.targetAudience || "",
              additionalContext: brandProfile?.additionalContext || "",
              // Full brand profile context for AI
              brandProfile: brandProfile ? {
                brandVoiceSummary: brandProfile.brandVoiceSummary,
                toneTraits: brandProfile.toneTraits,
                brandKeywords: brandProfile.brandKeywords,
                brandExamples: brandProfile.brandExamples,
                industries: brandProfile.industries,
                topics: brandProfile.topics,
                targetAudience: brandProfile.targetAudience,
                communicationGoals: brandProfile.communicationGoals,
                additionalContext: brandProfile.additionalContext,
                websiteUrl: brandProfile.websiteUrl,
              } : null,
              userContext: {
                companyName: tenant[0].name,
                industry: tenant[0].industry,
                companySize: tenant[0].companySize,
                description: tenant[0].description,
              },
            },
            status: "pending",
          });

          contentRequests.push({
            requestId: contentRequest.id,
            scheduledFor: scheduledDate,
            tenantId,
            userId,
            criteria: contentRequest.criteriaJson,
          });
        }
      }

      // Call n8n batch webhook asynchronously
      const n8nWebhookUrl = process.env.N8N_WEBHOOK_GENERATE_BATCH_POSTS;
      
      console.log(`[Batch Scheduling] Created batch ${batchId} with ${contentRequests.length} requests`);
      
      if (n8nWebhookUrl) {
        // Fire-and-forget: Call webhook async without waiting
        callN8nBatchWebhookAsync(
          n8nWebhookUrl,
          batchId,
          contentRequests,
          tenantId,
          userId,
          tenant[0].autoApproveAIPosts ?? false
        ).catch(err => {
          console.error('[Batch Scheduling] Async webhook call failed:', err);
        });
      } else {
        console.warn('[Batch Scheduling] N8N_WEBHOOK_GENERATE_BATCH_POSTS not configured');
        
        // Create warning notification
        await createNotification(
          tenantId,
          userId,
          'batch_warning',
          'Batch Scheduled (Webhook Not Configured)',
          `Created ${contentRequests.length} scheduled posts, but n8n webhook is not configured.`,
          { batchId, totalRequests: contentRequests.length }
        );
      }

      for (const cr of contentRequests) {
        broadcastContentRequestUpdate(tenantId, {
          requestId: cr.requestId,
          batchId,
          status: 'pending',
          totalCount: contentRequests.length,
        });
      }

      // Return immediately with batch info
      res.json({
        batchId,
        totalRequests: contentRequests.length,
        requestIds: contentRequests.map(r => r.requestId),
        status: "pending",
        message: n8nWebhookUrl
          ? "Batch scheduling request submitted. You'll receive notifications as posts are generated."
          : "Batch created. Configure N8N_WEBHOOK_GENERATE_BATCH_POSTS to enable AI generation.",
      });
    } catch (error) {
      console.error("Error scheduling batch posts:", error);
      res.status(500).json({ error: "Failed to schedule batch posts" });
    }
  });

  app.get("/api/content-requests/active", authenticateClerkDeferRLS, async (req, res) => {
    try {
      const tenantId = req.user?.tenantId;
      if (!tenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const cacheKey = `content_requests_active:${tenantId}`;
      const cached = await cacheGet<any>(cacheKey);
      if (cached) {
        return res.json(cached);
      }

      await req.ensureRLS!();
      const activeRequests = await db
        .select()
        .from(contentRequests)
        .where(and(
          eq(contentRequests.tenantId, tenantId),
          sql`${contentRequests.status} IN ('pending', 'processing')`
        ))
        .orderBy(sql`${contentRequests.createdAt} DESC`);

      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
      const recentlyCompleted = await db
        .select()
        .from(contentRequests)
        .where(and(
          eq(contentRequests.tenantId, tenantId),
          sql`${contentRequests.status} IN ('completed', 'failed')`,
          sql`${contentRequests.completedAt} > ${fiveMinutesAgo.toISOString()}`
        ))
        .orderBy(sql`${contentRequests.completedAt} DESC`)
        .limit(10);

      const result = {
        activeRequests,
        recentlyCompleted,
        hasActive: activeRequests.length > 0
      };
      await cacheSet(cacheKey, result, activeRequests.length > 0 ? 5 : 30);
      res.json(result);
    } catch (error) {
      console.error("Error fetching active content requests:", error);
      res.status(500).json({ error: "Failed to fetch active content requests" });
    }
  });

  // Get all content requests for current tenant
  app.get("/api/ai/requests", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Get user's tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;

      // Get all content requests for this tenant
      const requests = await storage.getContentRequests(tenantId, userId);

      res.json({ requests });
    } catch (error) {
      console.error("Error fetching content requests:", error);
      res.status(500).json({ error: "Failed to fetch content requests" });
    }
  });

  // Check for stale content requests and mark them as failed
  // This can be called periodically or manually to detect N8N workflow failures
  app.post("/api/ai/check-stale-requests", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Get user's tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;

      // Find stale requests (older than 15 minutes, still pending or processing)
      const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000);
      
      const staleRequests = await db
        .select()
        .from(contentRequests)
        .where(
          and(
            eq(contentRequests.tenantId, tenantId),
            or(
              eq(contentRequests.status, 'pending'),
              eq(contentRequests.status, 'processing')
            ),
            lt(contentRequests.createdAt, fifteenMinutesAgo)
          )
        );

      if (staleRequests.length === 0) {
        return res.json({ 
          message: "No stale requests found",
          markedAsFailed: 0 
        });
      }

      // Mark stale requests as failed
      const failedIds: string[] = [];
      const batchIds = new Set<string>();
      
      for (const request of staleRequests) {
        await storage.updateContentRequest(request.id, {
          status: "failed",
          errorMessage: "Request timed out - N8N workflow may have failed",
          errorDetails: { reason: "stale_timeout", originalStatus: request.status }
        });
        failedIds.push(request.id);
        if (request.batchId) {
          batchIds.add(request.batchId);
        }

        broadcastContentRequestUpdate(tenantId, {
          requestId: request.id,
          batchId: request.batchId ?? null,
          status: 'failed',
          progressDetail: 'Request timed out - N8N workflow may have failed',
        });
      }

      // Create notification for each affected batch
      const batchIdArray = Array.from(batchIds);
      for (const batchId of batchIdArray) {
        const batchRequests = staleRequests.filter(r => r.batchId === batchId);
        await createNotification(
          tenantId,
          userId,
          'batch_error',
          'Batch Generation Failed',
          `${batchRequests.length} post${batchRequests.length > 1 ? 's' : ''} failed to generate. The N8N workflow may have encountered an error.`,
          { batchId, failedCount: batchRequests.length }
        );
      }

      res.json({ 
        message: `Marked ${failedIds.length} stale requests as failed`,
        markedAsFailed: failedIds.length,
        affectedBatches: Array.from(batchIds)
      });
    } catch (error) {
      console.error("Error checking stale requests:", error);
      res.status(500).json({ error: "Failed to check stale requests" });
    }
  });

  app.get("/api/ai/queue-status", authenticateClerk, async (req, res) => {
    try {
      const status = await getQueueStatus();
      res.json(status);
    } catch (error) {
      console.error("Error getting queue status:", error);
      res.status(500).json({ error: "Failed to get queue status" });
    }
  });

  // Helper function to parse and normalize N8N content data format
  function parseN8NContentData(contentData: any): any {
    if (!contentData) return null;
    
    try {
      let parsed = contentData;
      
      // Handle double-escaped JSON string from N8N (e.g., "\"{ ... }\"")
      if (typeof parsed === 'string') {
        // Remove leading/trailing quotes and whitespace
        let cleanStr = parsed.trim();
        if (cleanStr.startsWith('"') && cleanStr.endsWith('"')) {
          cleanStr = cleanStr.slice(1, -1);
        }
        // Unescape escaped quotes
        cleanStr = cleanStr.replace(/\\"/g, '"');
        // Try to parse the JSON
        try {
          parsed = JSON.parse(cleanStr);
        } catch {
          // If parsing fails, try one more unescape level
          cleanStr = cleanStr.replace(/\\\\/g, '\\');
          try {
            parsed = JSON.parse(cleanStr);
          } catch {
            // Return the original string as content if all parsing fails
            return { text: String(contentData), content: String(contentData) };
          }
        }
      }
      
      // Handle array content (batch requests) - return untouched
      if (Array.isArray(parsed)) {
        return parsed;
      }
      
      // Now handle the parsed object - normalize field names
      if (typeof parsed === 'object' && parsed !== null) {
        const normalized: any = { ...parsed };
        
        // Map post_text to text and content for backwards compatibility
        if (parsed.post_text) {
          normalized.text = parsed.post_text;
          normalized.content = parsed.post_text;
        }
        
        // Map key_takeaways to keyTakeaways
        if (parsed.key_takeaways) {
          normalized.keyTakeaways = parsed.key_takeaways;
        }
        
        return normalized;
      }
      
      return { text: String(contentData), content: String(contentData) };
    } catch (e) {
      console.error('Error parsing N8N content data:', e);
      return { text: String(contentData), content: String(contentData) };
    }
  }

  // Get content request status by ID
  app.get("/api/ai/requests/:requestId", authenticateClerk, async (req, res) => {
    try {
      const { requestId } = req.params;
      const userId = req.user?.id;
      
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Get user's tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }
      const tenantId = user[0].currentTenantId;

      // Get content requests for this tenant
      const requests = await storage.getContentRequests(tenantId, userId);
      const request = requests.find(r => r.id === requestId);

      if (!request) {
        return res.status(404).json({ error: "Content request not found" });
      }

      // Parse and normalize the content data from N8N format
      const normalizedContentData = parseN8NContentData(request.contentData);
      
      res.json({
        ...request,
        contentData: normalizedContentData,
      });
    } catch (error) {
      console.error("Error fetching content request:", error);
      res.status(500).json({ error: "Failed to fetch content request" });
    }
  });


  // ============================================================================
  // PERMISSION SYSTEM API ENDPOINTS (SUPABASE)
  // ============================================================================

  // Get all roles
  app.get("/api/roles", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const roles = await storage.getRoles(user[0].currentTenantId!);
      res.json(roles);
    } catch (error) {
      console.error("Error fetching roles:", error);
      res.status(500).json({ error: "Failed to fetch roles" });
    }
  });

  // Get all features
  app.get("/api/features", authenticateClerk, async (req, res) => {
    try {
      const features = await storage.getFeatures();
      res.json(features);
    } catch (error) {
      console.error("Error fetching features:", error);
      res.status(500).json({ error: "Failed to fetch features" });
    }
  });

  // Get features for a specific role
  app.get("/api/roles/:roleId/features", authenticateClerk, async (req, res) => {
    try {
      const { roleId } = req.params;
      const features = await storage.getRoleFeatures(roleId);
      res.json(features);
    } catch (error) {
      console.error("Error fetching role features:", error);
      res.status(500).json({ error: "Failed to fetch role features" });
    }
  });

  // Check user permissions
  app.post("/api/users/:userId/permissions/check", authenticateClerk, async (req, res) => {
    try {
      const { userId } = req.params;
      const { featureKey, tenantId } = req.body;

      if (!featureKey || !tenantId) {
        return res.status(400).json({ error: "featureKey and tenantId are required" });
      }

      const hasPermission = await storage.hasPermission(userId, featureKey, tenantId);
      res.json({ hasPermission });
    } catch (error) {
      console.error("Error checking permissions:", error);
      res.status(500).json({ error: "Failed to check permissions" });
    }
  });

  // Get user permissions for a tenant
  app.get("/api/users/:userId/permissions/:tenantId", authenticateClerk, async (req, res) => {
    try {
      const { userId, tenantId } = req.params;
      const permissions = await storage.getUserPermissions(userId, tenantId);
      res.json(permissions);
    } catch (error) {
      console.error("Error fetching user permissions:", error);
      res.status(500).json({ error: "Failed to fetch user permissions" });
    }
  });

  // Get audit events for a tenant
  app.get("/api/audit-events", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const auditEvents = await storage.getAuditEvents(user[0].currentTenantId!);
      res.json(auditEvents);
    } catch (error) {
      console.error("Error fetching audit events:", error);
      res.status(500).json({ error: "Failed to fetch audit events" });
    }
  });

  // ============================================================================
  // TEAM MANAGEMENT API ENDPOINTS
  // ============================================================================

  // Get team statistics for current tenant
  app.get("/api/team/stats", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const tenantId = user[0].currentTenantId;

      // Get team member statistics using direct DB queries
      const teamMembers = await db
        .select()
        .from(tenantUsers)
        .where(and(
          eq(tenantUsers.tenantId, tenantId),
          eq(tenantUsers.isActive, true)
        ));
      
      // For now, use empty array for invites until table is available
      const pendingInvites = [];
      
      // Calculate role-based statistics
      const adminRoleIds = await Promise.all([
        storage.getRoleByKey("tenant_admin"),
        storage.getRoleByKey("admin")
      ]);
      
      const publisherRoleIds = await Promise.all([
        storage.getRoleByKey("posting_user"),
        storage.getRoleByKey("connect_only")
      ]);

      const admins = teamMembers.filter(member => 
        adminRoleIds.some(role => role && role.id === member.roleId)
      );
      
      const publishers = teamMembers.filter(member => 
        publisherRoleIds.some(role => role && role.id === member.roleId)
      );

      res.json({
        totalMembers: teamMembers.length,
        activeInvites: pendingInvites.length,
        admins: admins.length,
        publishers: publishers.length
      });
    } catch (error) {
      console.error("Error fetching team stats:", error);
      res.status(500).json({ error: "Failed to fetch team stats" });
    }
  });

  // Get team members for current tenant
  app.get("/api/team/members", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const tenantId = user[0].currentTenantId;
      
      // Get team members with their user details and roles
      const teamMembers = await db
        .select({
          id: tenantUsers.id,
          userId: tenantUsers.userId,
          roleId: tenantUsers.roleId,
          isActive: tenantUsers.isActive,
          joinedAt: tenantUsers.joinedAt,
          user: {
            id: users.id,
            firstName: users.firstName,
            lastName: users.lastName,
            email: users.email,
            avatarUrl: users.avatarUrl
          },
          role: {
            id: roles.id,
            roleKey: roles.roleKey,
            roleName: roles.roleName
          }
        })
        .from(tenantUsers)
        .innerJoin(users, eq(tenantUsers.userId, users.id))
        .innerJoin(roles, eq(tenantUsers.roleId, roles.id))
        .where(and(
          eq(tenantUsers.tenantId, tenantId),
          eq(tenantUsers.isActive, true)
        ));

      res.json(teamMembers);
    } catch (error) {
      console.error("Error fetching team members:", error);
      res.status(500).json({ error: "Failed to fetch team members" });
    }
  });

  // Get pending team invitations
  app.get("/api/team/invites", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const tenantId = user[0].currentTenantId;

      // Check permission to view invitations
      const hasPermission = await storage.hasPermission(tenantId, userId, "invite_users");
      if (!hasPermission) {
        return res.status(403).json({ error: "You don't have permission to view team invitations" });
      }

      // Get all pending invitations for this tenant
      const invitations = await db
        .select({
          id: teamInvitations.id,
          email: teamInvitations.email,
          roleKey: teamInvitations.roleKey,
          status: teamInvitations.status,
          invitedBy: teamInvitations.invitedBy,
          createdAt: teamInvitations.createdAt,
          expiresAt: teamInvitations.expiresAt,
          clerkInvitationId: teamInvitations.clerkInvitationId
        })
        .from(teamInvitations)
        .where(and(
          eq(teamInvitations.tenantId, tenantId),
          eq(teamInvitations.status, 'pending')
        ))
        .orderBy(teamInvitations.createdAt);

      res.json(invitations);
    } catch (error) {
      console.error("Error fetching team invites:", error);
      res.status(500).json({ error: "Failed to fetch team invites" });
    }
  });

  // Send team invitation using Clerk Organizations
  app.post("/api/team/invite", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      const { email, roleKey } = req.body;
      if (!email || !roleKey) {
        return res.status(400).json({ error: "Email and role are required" });
      }

      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const tenantId = user[0].currentTenantId;

      // Check if user has permission to invite team members
      const hasPermission = await storage.hasPermission(tenantId, userId, "invite_users");
      if (!hasPermission) {
        return res.status(403).json({ error: "You don't have permission to invite team members" });
      }

      // Get the tenant and its Clerk organization
      const tenant = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!tenant.length) {
        return res.status(400).json({ error: "Tenant not found." });
      }

      let clerkOrgId = tenant[0].clerkOrgId;

      // If tenant doesn't have a Clerk organization, create one automatically
      if (!clerkOrgId) {
        try {
          console.log(`Creating Clerk organization for tenant ${tenantId}`);
          
          const organization = await clerkClient.organizations.createOrganization({
            name: tenant[0].name || `Organization ${tenant[0].id}`,
            slug: `tenant-${tenant[0].id}`,
            publicMetadata: { 
              tenantId: tenant[0].id,
              isKlouterTenant: true
            }
          });

          // Update tenant with Clerk organization ID
          await db
            .update(tenants)
            .set({ clerkOrgId: organization.id })
            .where(eq(tenants.id, tenantId));

          // Add the current user (who is likely the tenant admin) to the organization
          try {
            await clerkClient.organizations.createOrganizationMembership({
              organizationId: organization.id,
              userId: userId,
              role: 'org:tenant_admin'
            });
            console.log(`Successfully added user ${userId} as org:tenant_admin to organization ${organization.id}`);
          } catch (membershipError) {
            console.error(`Critical error: Failed to add user to organization ${organization.id}:`, membershipError);
            // This is critical - if we can't add the user as a member, they won't be able to send invitations
            return res.status(500).json({ error: "Failed to create organization membership. Please try again or contact support." });
          }

          clerkOrgId = organization.id;
          console.log(`Successfully created organization ${organization.id} for tenant ${tenantId}`);

        } catch (orgError) {
          console.error("Error creating Clerk organization:", orgError);
          return res.status(500).json({ error: "Failed to create organization. Please try again." });
        }
      }

      // clerkOrgId is now set above

      // Get the role
      const role = await storage.getRoleByKey(roleKey);
      if (!role) {
        return res.status(400).json({ error: "Invalid role specified" });
      }

      // Check if user is already a member
      const existingMember = await db
        .select()
        .from(tenantUsers)
        .innerJoin(users, eq(tenantUsers.userId, users.id))
        .where(and(
          eq(tenantUsers.tenantId, tenantId),
          eq(users.email, email)
        ))
        .limit(1);

      if (existingMember.length > 0) {
        return res.status(400).json({ error: "User is already a team member" });
      }

      // Check if invitation already exists for this email
      const existingInvitation = await db
        .select()
        .from(teamInvitations)
        .where(and(
          eq(teamInvitations.tenantId, tenantId),
          eq(teamInvitations.email, email),
          eq(teamInvitations.status, 'pending')
        ))
        .limit(1);

      if (existingInvitation.length > 0) {
        return res.status(400).json({ error: "Invitation already pending for this email" });
      }

      try {
        const clerkRole = mapDatabaseRoleToClerk(roleKey);
        console.log(`Creating invitation with role: ${roleKey} -> ${clerkRole}`);
        console.log(`Organization ID: ${clerkOrgId}`);
        
        // Debug: Check organization details and available roles
        try {
          const orgDetails = await clerkClient.organizations.getOrganization({ 
            organizationId: clerkOrgId 
          });
          console.log(`Organization details:`, {
            id: orgDetails.id,
            name: orgDetails.name,
            slug: orgDetails.slug,
            membersCount: orgDetails.membersCount
          });
          
          // Check if user can access this org
          const membershipList = await clerkClient.organizations.getOrganizationMembershipList({
            organizationId: clerkOrgId
          });
          console.log(`User membership count:`, membershipList.totalCount);
          const userMembership = membershipList.data.find(m => m.publicUserData?.userId === userId);
          if (userMembership) {
            console.log(`User role:`, userMembership.role);
          } else {
            console.log(`User not found in organization members`);
          }
          
        } catch (debugError: any) {
          console.error(`Cannot get organization details:`, debugError);
          throw new Error(`Organization ${clerkOrgId} not accessible: ${debugError.message}`);
        }
        
        // Create Clerk organization invitation
        const clerkInvitation = await clerkClient.organizations.createOrganizationInvitation({
          organizationId: clerkOrgId,
          inviterUserId: userId,
          emailAddress: email,
          role: clerkRole,
          redirectUrl: process.env.REPLIT_DEV_DOMAIN 
            ? `https://${process.env.REPLIT_DEV_DOMAIN}/accept-invite/${tenantId}`
            : `${process.env.FRONTEND_URL || 'http://localhost:5000'}/accept-invite/${tenantId}`,
          publicMetadata: {
            tenantId: tenantId,
            roleKey: roleKey,
            invitedBy: userId
          }
        });

        // Store invitation in our database for tracking
        const dbInvitation = await db.insert(teamInvitations).values({
          tenantId: tenantId,
          clerkInvitationId: clerkInvitation.id,
          email: email,
          roleKey: roleKey,
          invitedBy: userId,
          expiresAt: new Date(clerkInvitation.expiresAt),
          status: 'pending'
        }).returning();

        // Log audit event
        await storage.createAuditEvent({
          tenantId,
          eventType: "user_invite",
          metadataJson: { 
            email, 
            roleKey, 
            clerkInvitationId: clerkInvitation.id,
            invitationId: dbInvitation[0].id,
            invitedBy: userId 
          }
        });

        console.log(`Created Clerk invitation ${clerkInvitation.id} for ${email} to join ${tenant[0].name}`);

        res.status(201).json({
          success: true,
          invitation: {
            id: dbInvitation[0].id,
            tenantId: tenantId,
            email: email,
            roleKey: roleKey,
            status: 'pending',
            invitedBy: userId,
            createdAt: dbInvitation[0].createdAt,
            expiresAt: dbInvitation[0].expiresAt
          },
          clerkInvitationId: clerkInvitation.id
        });

      } catch (clerkError) {
        console.error("Error creating Clerk invitation:", clerkError);
        return res.status(500).json({ error: "Failed to send invitation. Please try again." });
      }

    } catch (error) {
      console.error("Error sending team invitation:", error);
      res.status(500).json({ error: "Failed to send team invitation" });
    }
  });

  // Cancel team invitation
  app.delete("/api/team/invites/:invitationId", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      const { invitationId } = req.params;

      if (!userId || !invitationId) {
        return res.status(400).json({ error: "Invalid request" });
      }

      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const tenantId = user[0].currentTenantId;

      // Check permission to manage invitations
      const hasPermission = await storage.hasPermission(tenantId, userId, "invite_users");
      if (!hasPermission) {
        return res.status(403).json({ error: "You don't have permission to cancel invitations" });
      }

      // Get the invitation
      const invitation = await db
        .select()
        .from(teamInvitations)
        .where(and(
          eq(teamInvitations.id, invitationId),
          eq(teamInvitations.tenantId, tenantId),
          eq(teamInvitations.status, 'pending')
        ))
        .limit(1);

      if (!invitation.length) {
        return res.status(404).json({ error: "Invitation not found" });
      }

      try {
        // Revoke the Clerk invitation
        await clerkClient.invitations.revokeInvitation(invitation[0].clerkInvitationId);
        console.log(`Successfully revoked Clerk invitation ${invitation[0].clerkInvitationId}`);
      } catch (clerkError: any) {
        // If invitation not found (404), that's fine - it's already gone
        if (clerkError?.status === 404 || clerkError?.errors?.[0]?.code === 'resource_not_found') {
          console.log(`Clerk invitation ${invitation[0].clerkInvitationId} already removed or expired`);
        } else {
          console.error("Error revoking Clerk invitation:", clerkError);
        }
        // Continue even if Clerk revocation fails - we'll still cancel it in our DB
      }

      // Update invitation status to cancelled
      await db
        .update(teamInvitations)
        .set({ status: 'cancelled' })
        .where(eq(teamInvitations.id, invitationId));

      res.json({ success: true, message: "Invitation cancelled successfully" });

    } catch (error) {
      console.error("Error cancelling invitation:", error);
      res.status(500).json({ error: "Failed to cancel invitation" });
    }
  });

  // Resend team invitation  
  app.post("/api/team/invites/:invitationId/resend", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      const { invitationId } = req.params;

      if (!userId || !invitationId) {
        return res.status(400).json({ error: "Invalid request" });
      }

      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const tenantId = user[0].currentTenantId;

      // Check permission to manage invitations
      const hasPermission = await storage.hasPermission(tenantId, userId, "invite_users");
      if (!hasPermission) {
        return res.status(403).json({ error: "You don't have permission to resend invitations" });
      }

      // Get the invitation and tenant
      const invitation = await db
        .select()
        .from(teamInvitations)
        .where(and(
          eq(teamInvitations.id, invitationId),
          eq(teamInvitations.tenantId, tenantId),
          eq(teamInvitations.status, 'pending')
        ))
        .limit(1);

      if (!invitation.length) {
        return res.status(404).json({ error: "Invitation not found" });
      }

      const tenant = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!tenant.length) {
        return res.status(400).json({ error: "Tenant not found" });
      }

      let clerkOrgId = tenant[0].clerkOrgId;

      // If tenant doesn't have a Clerk organization, create one automatically
      if (!clerkOrgId) {
        try {
          console.log(`Creating Clerk organization for tenant ${tenantId} (resend endpoint)`);
          
          const organization = await clerkClient.organizations.createOrganization({
            name: tenant[0].name || `Organization ${tenant[0].id}`,
            slug: `tenant-${tenant[0].id}`,
            publicMetadata: { 
              tenantId: tenant[0].id,
              isKlouterTenant: true
            }
          });

          // Update tenant with Clerk organization ID
          await db
            .update(tenants)
            .set({ clerkOrgId: organization.id })
            .where(eq(tenants.id, tenantId));

          // Add the current user to the organization
          try {
            await clerkClient.organizations.createOrganizationMembership({
              organizationId: organization.id,
              userId: userId,
              role: 'org:tenant_admin'
            });
            console.log(`Successfully added user ${userId} as org:tenant_admin to organization ${organization.id} (resend endpoint)`);
          } catch (membershipError) {
            console.error(`Critical error: Failed to add user to organization ${organization.id}:`, membershipError);
            // This is critical - if we can't add the user as a member, they won't be able to send invitations
            return res.status(500).json({ error: "Failed to create organization membership. Please try again or contact support." });
          }

          clerkOrgId = organization.id;
          console.log(`Successfully created organization ${organization.id} for tenant ${tenantId} (resend endpoint)`);

        } catch (orgError) {
          console.error("Error creating Clerk organization:", orgError);
          return res.status(500).json({ error: "Failed to create organization. Please try again." });
        }
      }

      try {
        // Cancel the old Clerk invitation
        await clerkClient.invitations.revokeInvitation(invitation[0].clerkInvitationId);
      } catch (error) {
        // Ignore errors if invitation is already expired/revoked
        console.log("Old invitation already revoked or expired");
      }

      try {
        // Create a new Clerk invitation
        const newClerkInvitation = await clerkClient.organizations.createOrganizationInvitation({
          organizationId: clerkOrgId,
          inviterUserId: userId,
          emailAddress: invitation[0].email,
          role: mapDatabaseRoleToClerk(invitation[0].roleKey),
          redirectUrl: `${process.env.FRONTEND_URL || 'http://localhost:5000'}/accept-invite/${tenantId}`,
          publicMetadata: {
            tenantId: tenantId,
            roleKey: invitation[0].roleKey,
            invitedBy: userId
          }
        });

        // Update the invitation with new Clerk invitation ID and expiry
        await db
          .update(teamInvitations)
          .set({ 
            clerkInvitationId: newClerkInvitation.id,
            expiresAt: new Date(newClerkInvitation.expiresAt),
            createdAt: new Date() // Update sent time
          })
          .where(eq(teamInvitations.id, invitationId));

        console.log(`Resent invitation ${invitationId} with new Clerk invitation ${newClerkInvitation.id}`);

        res.json({ success: true, message: "Invitation resent successfully" });

      } catch (clerkError) {
        console.error("Error creating new Clerk invitation:", clerkError);
        res.status(500).json({ error: "Failed to resend invitation" });
      }

    } catch (error) {
      console.error("Error resending invitation:", error);
      res.status(500).json({ error: "Failed to resend invitation" });
    }
  });

  // Update team member role
  app.patch("/api/team/members/:memberId", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      const { memberId } = req.params;
      const { roleKey } = req.body;

      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const tenantId = user[0].currentTenantId;

      // Check permission
      const hasPermission = await storage.hasPermission(tenantId, userId, "manage_team_members");
      if (!hasPermission) {
        return res.status(403).json({ error: "You don't have permission to manage team members" });
      }

      // Get the new role
      const role = await storage.getRoleByKey(roleKey);
      if (!role) {
        return res.status(400).json({ error: "Invalid role specified" });
      }

      // Update the team member's role
      const [updatedMember] = await db
        .update(tenantUsers)
        .set({ roleId: role.id })
        .where(and(
          eq(tenantUsers.id, memberId),
          eq(tenantUsers.tenantId, tenantId)
        ))
        .returning();

      if (!updatedMember) {
        return res.status(404).json({ error: "Team member not found" });
      }

      // Log audit event
      await storage.createAuditEvent({
        tenantId,
        eventType: "role_change",
        metadataJson: { memberId, newRole: roleKey, changedBy: userId }
      });

      res.json(updatedMember);
    } catch (error) {
      console.error("Error updating team member:", error);
      res.status(500).json({ error: "Failed to update team member" });
    }
  });

  // Remove team member
  app.delete("/api/team/members/:memberId", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      const { memberId } = req.params;

      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const tenantId = user[0].currentTenantId;

      // Check permission
      const hasPermission = await storage.hasPermission(tenantId, userId, "manage_team_members");
      if (!hasPermission) {
        return res.status(403).json({ error: "You don't have permission to manage team members" });
      }

      // Deactivate the team member instead of deleting
      const [removedMember] = await db
        .update(tenantUsers)
        .set({ isActive: false })
        .where(and(
          eq(tenantUsers.id, memberId),
          eq(tenantUsers.tenantId, tenantId)
        ))
        .returning();

      if (!removedMember) {
        return res.status(404).json({ error: "Team member not found" });
      }

      // Log audit event
      await storage.createAuditEvent({
        tenantId,
        eventType: "permission_change",
        metadataJson: { memberId, action: "removed", changedBy: userId }
      });

      res.json({ message: "Team member removed successfully" });
    } catch (error) {
      console.error("Error removing team member:", error);
      res.status(500).json({ error: "Failed to remove team member" });
    }
  });

  // Migration endpoint: social_accounts → connectors/profiles
  // Admin-only endpoint to migrate legacy data
  app.post("/api/admin/migrate-social-accounts", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Get user's tenant
      const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const tenantId = user[0].currentTenantId;

      // Require tenant_admin permission
      const hasPermission = await storage.hasPermission(tenantId, userId, "manage_connectors");
      if (!hasPermission) {
        return res.status(403).json({ error: "Only tenant admins can run migration" });
      }

      // Get all social_accounts for this tenant
      const accounts = await db
        .select()
        .from(socialAccounts)
        .where(eq(socialAccounts.tenantId, tenantId));

      const migrationResults = {
        connectorsCreated: 0,
        profilesCreated: 0,
        sharingCreated: 0,
        postsUpdated: 0,
        errors: [] as any[],
      };

      // Migrate each social account
      for (const account of accounts) {
        try {
          // 1. Create or find connector
          let connector = await db
            .select()
            .from(socialConnectors)
            .where(and(
              eq(socialConnectors.userId, account.userId),
              eq(socialConnectors.platform, account.platform)
            ))
            .limit(1);

          if (!connector.length) {
            // Create new connector even if no tokens (for post migration)
            // Encrypt placeholder tokens if missing to satisfy constraints and prevent decrypt errors
            let finalAccessToken = account.accessToken;
            let finalRefreshToken = account.refreshToken;
            
            if (!finalAccessToken) {
              // Encrypt placeholders that will decrypt cleanly but be recognized as invalid
              finalAccessToken = encryptToken("MIGRATED_PLACEHOLDER_NO_TOKEN");
              finalRefreshToken = encryptToken("MIGRATED_PLACEHOLDER_NO_TOKEN"); // Also set refresh token
            }
            
            const [newConnector] = await db
              .insert(socialConnectors)
              .values({
                userId: account.userId,
                platform: account.platform,
                accessToken: finalAccessToken,
                refreshToken: finalRefreshToken,
                expiresAt: account.expiresAt,
                tokenScopes: [], // Legacy data doesn't have scopes
                isActive: account.accessToken ? account.isConnected : false, // Mark inactive if no token
                metadata: {
                  ...(account.metadata || {}),
                  migrated: true,
                  hadToken: !!account.accessToken,
                },
              })
              .returning();
            
            connector = [newConnector];
            migrationResults.connectorsCreated++;
          }

          const connectorId = connector[0].id;

          // 2. Create social profile
          const existingProfile = await db
            .select()
            .from(socialProfiles)
            .where(and(
              eq(socialProfiles.connectorId, connectorId),
              eq(socialProfiles.profileId, account.accountId)
            ))
            .limit(1);

          let profileId: string;

          if (!existingProfile.length) {
            const [newProfile] = await db
              .insert(socialProfiles)
              .values({
                connectorId,
                platform: account.platform,
                accountType: "personal", // Default - legacy data doesn't distinguish
                profileId: account.accountId,
                profileName: account.accountName,
                profileHandle: null,
                profileUrl: null,
                avatarUrl: null,
                followerCount: null,
                canPost: true,
                metadata: {},
              })
              .returning();
            
            profileId = newProfile.id;
            migrationResults.profilesCreated++;
          } else {
            profileId = existingProfile[0].id;
          }

          // 3. Share profile with tenant (if not already shared)
          const existingSharing = await db
            .select()
            .from(tenantSocialProfiles)
            .where(and(
              eq(tenantSocialProfiles.tenantId, tenantId),
              eq(tenantSocialProfiles.profileId, profileId)
            ))
            .limit(1);

          if (!existingSharing.length) {
            await db
              .insert(tenantSocialProfiles)
              .values({
                tenantId,
                profileId,
                canPost: true,
                canViewAnalytics: true,
                sharedBy: account.userId,
                isActive: account.isConnected,
                metadata: {},
              });
            
            migrationResults.sharingCreated++;
          }

        } catch (error) {
          migrationResults.errors.push({
            accountId: account.id,
            accountName: account.accountName,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      // 4. Migrate posts: Update posts that have socialAccountIds but not profileIds
      // This is complex because we need to map old account IDs to new profile IDs
      // For now, we'll log this as a separate step
      const postsToMigrate = await db
        .select()
        .from(posts)
        .where(and(
          eq(posts.tenantId, tenantId),
          isNull(posts.profileIds)
        ));

      for (const post of postsToMigrate) {
        try {
          if (post.socialAccountIds && post.socialAccountIds.length > 0) {
            // Map each socialAccountId to corresponding profileId
            const profileIds: string[] = [];
            
            for (const accountId of post.socialAccountIds) {
              // Find the social account
              const account = accounts.find(a => a.id === accountId);
              if (!account) continue;

              // Find the profile that matches this account
              const connector = await db
                .select()
                .from(socialConnectors)
                .where(and(
                  eq(socialConnectors.userId, account.userId),
                  eq(socialConnectors.platform, account.platform)
                ))
                .limit(1);

              if (!connector.length) continue;

              const profile = await db
                .select()
                .from(socialProfiles)
                .where(and(
                  eq(socialProfiles.connectorId, connector[0].id),
                  eq(socialProfiles.profileId, account.accountId)
                ))
                .limit(1);

              if (profile.length) {
                profileIds.push(profile[0].id);
              }
            }

            // Update the post with profileIds
            if (profileIds.length > 0) {
              await db
                .update(posts)
                .set({ profileIds })
                .where(eq(posts.id, post.id));
              
              migrationResults.postsUpdated++;
            }
          }
        } catch (error) {
          migrationResults.errors.push({
            postId: post.id,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      // Log migration completion to audit trail
      await storage.createAuditEvent({
        tenantId,
        userId,
        eventType: "data_access",
        metadataJson: {
          action: "migration_social_accounts",
          results: migrationResults,
          accountsProcessed: accounts.length,
          timestamp: new Date().toISOString(),
        }
      });

      res.json({
        success: true,
        message: "Migration completed",
        results: migrationResults,
        accountsProcessed: accounts.length,
      });

    } catch (error) {
      console.error("Migration error:", error);
      
      // Log migration failure to audit trail
      try {
        const user = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
        if (user.length && user[0].currentTenantId) {
          await storage.createAuditEvent({
            tenantId: user[0].currentTenantId,
            userId: req.user!.id,
            eventType: "data_access",
            metadataJson: {
              action: "migration_social_accounts_failed",
              error: error instanceof Error ? error.message : String(error),
              timestamp: new Date().toISOString(),
            }
          });
        }
      } catch (auditError) {
        console.error("Failed to log migration error:", auditError);
      }
      
      res.status(500).json({ 
        error: "Migration failed", 
        details: error instanceof Error ? error.message : String(error) 
      });
    }
  });

  const httpServer = createServer(app);

  return httpServer;
}
