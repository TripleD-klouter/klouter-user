import type { Express } from "express";
import { storage } from "./storage";
import { authenticateClerk } from './clerk-auth';
import { ProviderFactory, type SupportedPlatform } from './oauth/ProviderFactory';
import { z } from 'zod';
import { db } from './db';
import { sql } from 'drizzle-orm';
import { users } from '../shared/schema';
import { cacheGet, cacheSet, cacheDel } from './redis';

export function registerConnectorRoutes(app: Express) {
  
  const oauthStates = new Map<string, { 
    userId: string; 
    platform: string; 
    createdAt: number;
    codeVerifier?: string;
  }>();
  
  setInterval(() => {
    const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
    for (const [state, data] of Array.from(oauthStates.entries())) {
      if (data.createdAt < fiveMinutesAgo) {
        oauthStates.delete(state);
      }
    }
  }, 60000);

  app.get("/api/connectors/:platform/auth", authenticateClerk, async (req, res) => {
    try {
      const platform = req.params.platform as SupportedPlatform;
      const userId = req.user!.id;
      
      const user = await db.select().from(users).where(sql`${users.id} = ${userId}`).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const tenantId = user[0].currentTenantId;
      const hasPermission = await storage.hasPermission(tenantId, userId, "connect_accounts");
      if (!hasPermission) {
        return res.status(403).json({ error: "You don't have permission to connect social accounts" });
      }
      
      if (!ProviderFactory.isPlatformSupported(platform)) {
        return res.status(400).json({ error: `Unsupported platform: ${platform}` });
      }

      const provider = ProviderFactory.getProvider(platform);
      const authResult = provider.generateAuthUrl() as { url: string; state: string; codeVerifier?: string };
      
      oauthStates.set(authResult.state, { 
        userId, 
        platform, 
        createdAt: Date.now(),
        codeVerifier: authResult.codeVerifier
      });
      
      res.json({ authUrl: authResult.url, state: authResult.state });
    } catch (error) {
      console.error('Error generating auth URL:', error);
      res.status(500).json({ error: 'Failed to generate auth URL' });
    }
  });

  app.get("/api/connectors/:platform/callback", async (req, res) => {
    try {
      const platform = req.params.platform as SupportedPlatform;
      const code = req.query.code as string;
      const state = req.query.state as string;
      const error = req.query.error as string;

      if (error) {
        return res.redirect(`/my-connectors?error=${encodeURIComponent(error)}`);
      }

      if (!code || !state) {
        return res.redirect('/my-connectors?error=missing_params');
      }

      const storedState = oauthStates.get(state);
      if (!storedState || storedState.platform !== platform) {
        return res.redirect('/my-connectors?error=invalid_state');
      }

      const userId = storedState.userId;
      oauthStates.delete(state);

      if (!ProviderFactory.isPlatformSupported(platform)) {
        return res.status(400).json({ error: `Unsupported platform: ${platform}` });
      }

      const provider = ProviderFactory.getProvider(platform);

      if (platform === 'twitter' && storedState.codeVerifier) {
        (provider as any).setCodeVerifier(storedState.codeVerifier);
      }

      const tokens = await provider.exchangeCodeForToken(code);

      const encryptedAccessToken = provider.encryptToken(tokens.access_token);
      const encryptedRefreshToken = tokens.refresh_token 
        ? provider.encryptToken(tokens.refresh_token) 
        : null;

      const expiresAt = tokens.expires_in 
        ? new Date(Date.now() + tokens.expires_in * 1000)
        : null;

      // Always create a new connector - allows multiple accounts per platform
      const connector = await storage.createConnector({
        userId,
        platform,
        accessToken: encryptedAccessToken,
        refreshToken: encryptedRefreshToken,
        expiresAt,
        tokenScopes: tokens.scope?.split(' '),
        isActive: true,
        lastRefreshedAt: new Date(),
      });

      const user = await storage.getUser(userId);
      if (user?.currentTenantId) {
        await storage.createAuditEvent({
          tenantId: user.currentTenantId,
          userId,
          eventType: 'connector_added',
          resourceType: 'social_connector',
          resourceId: connector.id,
          newData: {
            platform,
            tokenScopes: tokens.scope?.split(' '),
            expiresAt: expiresAt?.toISOString(),
          },
        });
      }

      const decryptedAccessToken = provider.decryptToken(connector!.accessToken);
      const profiles = await provider.discoverProfiles(decryptedAccessToken);

      const tenantId = user?.currentTenantId;

      for (const profileData of profiles) {
        const existingProfile = await storage.getProfileByPlatformAndProfileId(
          profileData.platform,
          profileData.profile_id
        );

        let profile;
        if (existingProfile) {
          profile = await storage.updateProfile(existingProfile.id, {
            profileName: profileData.profile_name,
            profileHandle: profileData.profile_handle,
            profileUrl: profileData.profile_url,
            avatarUrl: profileData.avatar_url,
            followerCount: profileData.follower_count,
            canPost: profileData.can_post,
            metadata: profileData.metadata,
          });
        } else {
          profile = await storage.createProfile({
            connectorId: connector!.id,
            platform: profileData.platform as any,
            accountType: profileData.account_type,
            profileId: profileData.profile_id,
            profileName: profileData.profile_name,
            profileHandle: profileData.profile_handle,
            profileUrl: profileData.profile_url,
            avatarUrl: profileData.avatar_url,
            followerCount: profileData.follower_count,
            canPost: profileData.can_post,
            metadata: profileData.metadata,
          });
        }

        // Auto-share the profile with the user's current tenant
        if (tenantId && profile) {
          const existingShare = await storage.getSharedProfile(tenantId, profile.id);
          if (!existingShare) {
            await storage.shareProfileWithTenant({
              tenantId,
              profileId: profile.id,
              canPost: true,
              canViewAnalytics: true,
              sharedBy: userId,
              isActive: true,
            });

            // Create audit event for auto-sharing
            await storage.createAuditEvent({
              tenantId,
              userId,
              eventType: 'profile_shared',
              resourceType: 'social_profile',
              resourceId: profile.id,
              newData: {
                platform: profileData.platform,
                profileName: profileData.profile_name,
                autoShared: true,
              },
            });
          }
        }
      }

      await cacheDel(`connectors:${userId}`);
      if (tenantId) {
        await cacheDel(`shared_profiles:${tenantId}`, `social_accounts:${tenantId}`, `dashboard:${tenantId}`);
      }
      res.redirect(`/my-connectors?success=true&profiles=${profiles.length}`);
    } catch (error) {
      console.error('Error in OAuth callback:', error);
      res.redirect('/my-connectors?error=oauth_failed');
    }
  });

  app.get("/api/connectors", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user!.id;
      
      const user = await db.select().from(users).where(sql`${users.id} = ${userId}`).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const tenantId = user[0].currentTenantId;
      const hasPermission = await storage.hasPermission(tenantId, userId, "view_connectors");
      if (!hasPermission) {
        return res.status(403).json({ error: "You don't have permission to view connectors" });
      }
      
      const cacheKey = `connectors:${userId}`;
      const cached = await cacheGet<any[]>(cacheKey);
      if (cached) {
        return res.json(cached);
      }

      const connectors = await storage.getConnectorsByUser(userId);
      
      const connectorsWithProfiles = await Promise.all(
        connectors.map(async (connector) => {
          const profiles = await storage.getProfilesByConnector(connector.id);
          return {
            ...connector,
            accessToken: undefined,
            refreshToken: undefined,
            profiles,
          };
        })
      );

      await cacheSet(cacheKey, connectorsWithProfiles, 300);
      res.json(connectorsWithProfiles);
    } catch (error) {
      console.error('Error fetching connectors:', error);
      res.status(500).json({ error: 'Failed to fetch connectors' });
    }
  });

  app.delete("/api/connectors/:id", authenticateClerk, async (req, res) => {
    try {
      const connectorId = req.params.id;
      const userId = req.user!.id;

      const user = await db.select().from(users).where(sql`${users.id} = ${userId}`).limit(1);
      if (!user.length || !user[0].currentTenantId) {
        return res.status(400).json({ error: "User must be associated with a tenant" });
      }

      const tenantId = user[0].currentTenantId;
      const hasPermission = await storage.hasPermission(tenantId, userId, "manage_connectors");
      if (!hasPermission) {
        return res.status(403).json({ error: "You don't have permission to manage connectors" });
      }

      const connector = await storage.getConnector(connectorId);
      if (!connector) {
        return res.status(404).json({ error: 'Connector not found' });
      }

      if (connector.userId !== userId) {
        return res.status(403).json({ error: 'Not authorized to delete this connector' });
      }

      const success = await storage.deleteConnector(connectorId);
      await cacheDel(`connectors:${userId}`, `shared_profiles:${tenantId}`, `social_accounts:${tenantId}`, `dashboard:${tenantId}`);
      res.json({ success });
    } catch (error) {
      console.error('Error deleting connector:', error);
      res.status(500).json({ error: 'Failed to delete connector' });
    }
  });

  const shareProfileSchema = z.object({
    profileIds: z.array(z.string()),
    tenantId: z.string(),
  });

  app.post("/api/connectors/share", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user!.id;
      const { profileIds, tenantId } = shareProfileSchema.parse(req.body);

      const tenantUser = await storage.getTenantUser(tenantId, userId);
      if (!tenantUser || !tenantUser.isActive) {
        return res.status(403).json({ error: 'You do not have access to this tenant' });
      }

      const hasPermission = await storage.hasPermission(tenantId, userId, "share_profiles");
      if (!hasPermission) {
        await storage.createAuditEvent({
          tenantId,
          userId,
          eventType: 'profile_shared',
          resourceType: 'tenant_social_profile',
          metadataJson: {
            action: 'share_denied',
            reason: 'insufficient_permissions',
            attemptedProfiles: profileIds,
          },
        });
        return res.status(403).json({ error: "You don't have permission to share profiles with the team" });
      }

      const sharedProfiles = [];

      for (const profileId of profileIds) {
        const profile = await storage.getProfile(profileId);
        if (!profile) {
          await storage.createAuditEvent({
            tenantId,
            userId,
            eventType: 'profile_shared',
            resourceType: 'tenant_social_profile',
            metadataJson: {
              action: 'share_failed',
              reason: 'profile_not_found',
              profileId,
            },
          });
          continue;
        }

        const connector = await storage.getConnector(profile.connectorId);
        if (!connector || connector.userId !== userId) {
          await storage.createAuditEvent({
            tenantId,
            userId,
            eventType: 'profile_shared',
            resourceType: 'tenant_social_profile',
            metadataJson: {
              action: 'share_denied',
              reason: 'not_profile_owner',
              profileId,
              profileName: profile.profileName,
            },
          });
          continue;
        }

        const existingShare = await storage.getSharedProfile(tenantId, profileId);
        
        if (!existingShare) {
          const share = await storage.shareProfileWithTenant({
            tenantId,
            profileId,
            canPost: true,
            canViewAnalytics: true,
            sharedBy: userId,
            isActive: true,
          });
          sharedProfiles.push(share);

          await storage.createAuditEvent({
            tenantId,
            userId,
            eventType: 'profile_shared',
            resourceType: 'tenant_social_profile',
            resourceId: share.id,
            newData: {
              profileId,
              profileName: profile.profileName,
              platform: profile.platform,
              canPost: true,
              canViewAnalytics: true,
            },
          });
        }
      }

      await cacheDel(`shared_profiles:${tenantId}`, `social_accounts:${tenantId}`, `dashboard:${tenantId}`);
      res.json({ 
        success: true, 
        sharedCount: sharedProfiles.length 
      });
    } catch (error) {
      console.error('Error sharing profiles:', error);
      res.status(500).json({ error: 'Failed to share profiles' });
    }
  });

  async function setRLSUserId(userId: string) {
    // PostgreSQL SET command doesn't support parameterized queries
    // Sanitize the userId to prevent SQL injection (remove any quotes)
    const sanitizedUserId = userId.replace(/'/g, "''");
    await db.execute(sql.raw(`SET app.current_user_id = '${sanitizedUserId}'`));
  }

  app.get("/api/profiles/shared", authenticateClerk, async (req, res) => {
    try {
      const userId = req.user!.id;
      
      const userRecord = await storage.getUser(userId);
      const tenantId = userRecord?.currentTenantId;

      if (!tenantId) {
        return res.status(400).json({ error: 'No tenant selected' });
      }

      const hasPermission = await storage.hasPermission(tenantId, userId, "view_connectors");
      if (!hasPermission) {
        return res.status(403).json({ error: "You don't have permission to view shared profiles" });
      }

      const cacheKey = `shared_profiles:${tenantId}`;
      const cached = await cacheGet<any>(cacheKey);
      if (cached) {
        return res.json(cached);
      }

      await setRLSUserId(userId);

      const sharedProfileRecords = await storage.getSharedProfiles(tenantId);

      const profilesWithDetails = await Promise.all(
        sharedProfileRecords.map(async (share) => {
          const profile = await storage.getProfile(share.profileId);
          if (!profile) return null;
          
          return {
            id: share.id,
            profileId: share.profileId,
            platform: profile.platform,
            displayName: profile.profileName,
            profileType: profile.accountType,
            canPost: share.canPost,
          };
        })
      );

      const profiles = profilesWithDetails.filter(p => p !== null);
      const result = { profiles };
      await cacheSet(cacheKey, result, 300);
      res.json(result);
    } catch (error) {
      console.error('Error fetching shared profiles:', error);
      res.status(500).json({ error: 'Failed to fetch shared profiles' });
    }
  });

  app.delete("/api/profiles/shared/:id", authenticateClerk, async (req, res) => {
    try {
      const shareId = req.params.id;
      const userId = req.user!.id;

      const share = await db.query.tenantSocialProfiles.findFirst({
        where: (tsp, { eq }) => eq(tsp.id, shareId)
      });

      if (!share) {
        const user = await storage.getUser(userId);
        if (user?.currentTenantId) {
          await storage.createAuditEvent({
            tenantId: user.currentTenantId,
            userId,
            eventType: 'profile_unshared',
            resourceType: 'tenant_social_profile',
            resourceId: shareId,
            metadataJson: {
              action: 'unshare_failed',
              reason: 'share_not_found',
            },
          });
        }
        return res.status(404).json({ error: 'Shared profile not found' });
      }

      if (share.sharedBy !== userId) {
        const user = await storage.getUser(userId);
        if (user?.currentTenantId) {
          await storage.createAuditEvent({
            tenantId: user.currentTenantId,
            userId,
            eventType: 'profile_unshared',
            resourceType: 'tenant_social_profile',
            resourceId: shareId,
            metadataJson: {
              action: 'unshare_denied',
              reason: 'not_authorized',
              sharedBy: share.sharedBy,
            },
          });
        }
        return res.status(403).json({ error: 'Not authorized to unshare this profile' });
      }

      const user = await db.select().from(users).where(sql`${users.id} = ${userId}`).limit(1);
      if (user.length && user[0].currentTenantId) {
        const tenantId = user[0].currentTenantId;
        const hasPermission = await storage.hasPermission(tenantId, userId, "share_profiles");
        if (!hasPermission) {
          return res.status(403).json({ error: "You don't have permission to manage shared profiles" });
        }
      }

      const profile = await storage.getProfile(share.profileId);

      const success = await storage.unshareProfile(shareId);

      if (success && user.length && user[0].currentTenantId) {
        await storage.createAuditEvent({
          tenantId: user[0].currentTenantId,
          userId,
          eventType: 'profile_unshared',
          resourceType: 'tenant_social_profile',
          resourceId: shareId,
          oldData: {
            profileId: share.profileId,
            profileName: profile?.profileName,
            platform: profile?.platform,
          },
        });
      }

      res.json({ success });
    } catch (error) {
      console.error('Error unsharing profile:', error);
      res.status(500).json({ error: 'Failed to unshare profile' });
    }
  });
}
