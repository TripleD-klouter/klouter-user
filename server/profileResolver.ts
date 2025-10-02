import { db } from './db';
import { socialProfiles, socialConnectors, tenantSocialProfiles } from '@shared/schema';
import { eq, and } from 'drizzle-orm';
import { ProviderFactory } from './oauth/ProviderFactory';

export interface ResolvedProfile {
  profileId: string;
  tenantShareId: string;
  platform: string;
  accountType: string;
  profileName: string;
  profileHandle: string | null;
  profileIdentifier: string; // LinkedIn URN, Twitter ID, etc.
  connectorId: string;
  connectorUserId: string;
  accessToken: string; // decrypted
  refreshToken: string | null; // decrypted
  expiresAt: Date | null;
  metadata: any;
}

export interface ProfileResolutionError {
  profileId: string;
  error: string;
  code: 'NOT_FOUND' | 'NOT_SHARED' | 'NO_POST_PERMISSION' | 'CONNECTOR_INACTIVE' | 'MISSING_TOKEN';
}

export async function resolveProfilesToConnectors(
  profileIds: string[],
  tenantId: string
): Promise<{
  resolved: ResolvedProfile[];
  errors: ProfileResolutionError[];
}> {
  const resolved: ResolvedProfile[] = [];
  const errors: ProfileResolutionError[] = [];

  for (const profileId of profileIds) {
    try {
      // 1. Look up tenant_social_profiles (verify sharing and permissions)
      const tenantProfile = await db.query.tenantSocialProfiles.findFirst({
        where: and(
          eq(tenantSocialProfiles.tenantId, tenantId),
          eq(tenantSocialProfiles.profileId, profileId),
          eq(tenantSocialProfiles.isActive, true)
        ),
      });

      if (!tenantProfile) {
        errors.push({
          profileId,
          error: 'Profile not shared with this tenant',
          code: 'NOT_SHARED',
        });
        continue;
      }

      if (!tenantProfile.canPost) {
        errors.push({
          profileId,
          error: 'No posting permission for this profile',
          code: 'NO_POST_PERMISSION',
        });
        continue;
      }

      // 2. Get the social profile
      const profile = await db.query.socialProfiles.findFirst({
        where: eq(socialProfiles.id, profileId),
      });

      if (!profile) {
        errors.push({
          profileId,
          error: 'Profile not found',
          code: 'NOT_FOUND',
        });
        continue;
      }

      // 3. Get the connector
      const connector = await db.query.socialConnectors.findFirst({
        where: eq(socialConnectors.id, profile.connectorId),
      });

      if (!connector) {
        errors.push({
          profileId,
          error: 'Connector not found',
          code: 'NOT_FOUND',
        });
        continue;
      }

      if (!connector.isActive) {
        errors.push({
          profileId,
          error: 'Connector is inactive',
          code: 'CONNECTOR_INACTIVE',
        });
        continue;
      }

      if (!connector.accessToken) {
        errors.push({
          profileId,
          error: 'No access token available',
          code: 'MISSING_TOKEN',
        });
        continue;
      }

      // 4. Decrypt tokens using the appropriate provider
      const provider = ProviderFactory.getProvider(connector.platform as any);
      const decryptedAccessToken = provider.decryptToken(connector.accessToken);
      const decryptedRefreshToken = connector.refreshToken
        ? provider.decryptToken(connector.refreshToken)
        : null;
      
      // Check for migrated placeholder tokens (requires reconnection)
      if (decryptedAccessToken === 'MIGRATED_PLACEHOLDER_NO_TOKEN') {
        errors.push({
          profileId,
          error: 'Account requires reconnection (migrated from legacy system)',
          code: 'CONNECTOR_INACTIVE',
        });
        continue;
      }

      // 5. Build resolved profile
      resolved.push({
        profileId,
        tenantShareId: tenantProfile.id,
        platform: profile.platform,
        accountType: profile.accountType,
        profileName: profile.profileName,
        profileHandle: profile.profileHandle,
        profileIdentifier: profile.profileId, // LinkedIn URN, Twitter ID, etc.
        connectorId: connector.id,
        connectorUserId: connector.userId,
        accessToken: decryptedAccessToken,
        refreshToken: decryptedRefreshToken,
        expiresAt: connector.expiresAt,
        metadata: profile.metadata || {},
      });
    } catch (error) {
      errors.push({
        profileId,
        error: error instanceof Error ? error.message : 'Unknown error',
        code: 'NOT_FOUND',
      });
    }
  }

  return { resolved, errors };
}

// Group resolved profiles by platform
export function groupByPlatform(profiles: ResolvedProfile[]): Map<string, ResolvedProfile[]> {
  const grouped = new Map<string, ResolvedProfile[]>();
  
  for (const profile of profiles) {
    const existing = grouped.get(profile.platform) || [];
    existing.push(profile);
    grouped.set(profile.platform, existing);
  }
  
  return grouped;
}
