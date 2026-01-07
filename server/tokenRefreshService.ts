import { storage } from './storage';
import { ProviderFactory } from './oauth/ProviderFactory';
import { OAuthProvider } from './oauth/OAuthProvider';

export class TokenRefreshService {
  private isRunning = false;
  private intervalId: NodeJS.Timeout | null = null;

  start(intervalMinutes: number = 60) {
    if (this.isRunning) {
      console.log('Token refresh service is already running');
      return;
    }

    this.isRunning = true;
    console.log(`Starting token refresh service (checking every ${intervalMinutes} minutes)`);

    this.intervalId = setInterval(async () => {
      await this.refreshExpiringTokens();
    }, intervalMinutes * 60 * 1000);

    // Delay initial check by 10 seconds to allow database to warm up
    setTimeout(() => {
      this.refreshExpiringTokensWithRetry(3, 5000);
    }, 10000);
  }

  private async refreshExpiringTokensWithRetry(maxRetries: number, delayMs: number) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        await this.refreshExpiringTokens();
        return;
      } catch (error) {
        const isConnectionError = error instanceof Error && 
          (error.message.includes('connection') || error.message.includes('08006'));
        
        if (isConnectionError && attempt < maxRetries) {
          console.log(`[TokenRefresh] Database connection failed, retrying in ${delayMs / 1000}s (attempt ${attempt}/${maxRetries})`);
          await new Promise(resolve => setTimeout(resolve, delayMs));
        } else {
          console.error(`[TokenRefresh] Failed after ${attempt} attempts:`, error);
        }
      }
    }
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isRunning = false;
    console.log('Token refresh service stopped');
  }

  async refreshExpiringTokens() {
    try {
      console.log('Checking for tokens that need refresh...');

      // Retry database query with exponential backoff for connection errors
      let connectors: Awaited<ReturnType<typeof storage.getConnectorsNeedingRefresh>> = [];
      let lastError: Error | null = null;
      
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          connectors = await storage.getConnectorsNeedingRefresh(24);
          lastError = null;
          break;
        } catch (error) {
          lastError = error instanceof Error ? error : new Error(String(error));
          const isConnectionError = lastError.message.includes('connection') || 
                                    lastError.message.includes('08006') ||
                                    lastError.message.includes('authentication');
          
          if (isConnectionError && attempt < 3) {
            const delay = attempt * 5000; // 5s, 10s
            console.log(`[TokenRefresh] Database connection failed, retrying in ${delay / 1000}s (attempt ${attempt}/3)`);
            await new Promise(resolve => setTimeout(resolve, delay));
          } else {
            throw lastError;
          }
        }
      }

      if (connectors.length === 0) {
        console.log('No tokens need refreshing at this time');
        return;
      }

      console.log(`Found ${connectors.length} connectors with tokens needing refresh`);

      for (const connector of connectors) {
        try {
          await this.refreshConnectorToken(connector.id, connector.platform, connector.refreshToken);
        } catch (error) {
          console.error(`Failed to refresh token for connector ${connector.id}:`, error);
          
          const user = await storage.getUser(connector.userId);
          if (user?.currentTenantId) {
            await storage.createAuditEvent({
              tenantId: user.currentTenantId,
              userId: connector.userId,
              eventType: 'token_refresh_failed',
              resourceType: 'social_connector',
              resourceId: connector.id,
              metadataJson: {
                connectorId: connector.id,
                platform: connector.platform,
                error: error instanceof Error ? error.message : 'Unknown error',
              },
            });
          }
        }
      }

      console.log('Token refresh check completed');
    } catch (error) {
      console.error('Error in token refresh service:', error);
    }
  }

  private async refreshConnectorToken(connectorId: string, platform: string, encryptedRefreshToken: string | null) {
    if (!encryptedRefreshToken) {
      throw new Error('No refresh token available for connector');
    }

    const provider = ProviderFactory.getProvider(platform as 'linkedin' | 'twitter' | 'facebook' | 'instagram');
    if (!provider) {
      throw new Error(`No provider found for platform: ${platform}`);
    }

    if (!('refreshAccessToken' in provider)) {
      throw new Error(`Provider ${platform} does not support token refresh`);
    }

    const decryptedRefreshToken = (provider as OAuthProvider).decryptToken(encryptedRefreshToken);
    
    // Skip migrated placeholder tokens (requires reconnection)
    if (decryptedRefreshToken === 'MIGRATED_PLACEHOLDER_NO_TOKEN') {
      throw new Error('Connector has placeholder token from migration - requires reconnection');
    }

    const newTokens = await (provider as any).refreshAccessToken(decryptedRefreshToken);

    const encryptedAccessToken = (provider as OAuthProvider).encryptToken(newTokens.access_token);
    const encryptedNewRefreshToken = newTokens.refresh_token 
      ? (provider as OAuthProvider).encryptToken(newTokens.refresh_token)
      : undefined;

    const expiresAt = new Date();
    expiresAt.setSeconds(expiresAt.getSeconds() + newTokens.expires_in);

    await storage.updateConnectorTokens(
      connectorId,
      encryptedAccessToken,
      encryptedNewRefreshToken || encryptedRefreshToken,
      expiresAt
    );

    const connector = await storage.getConnector(connectorId);
    if (connector) {
      const user = await storage.getUser(connector.userId);
      if (user?.currentTenantId) {
        await storage.createAuditEvent({
          tenantId: user.currentTenantId,
          userId: connector.userId,
          eventType: 'token_refreshed',
          resourceType: 'social_connector',
          resourceId: connectorId,
          metadataJson: {
            platform,
            expiresAt: expiresAt.toISOString(),
          },
        });
      }
    }

    console.log(`Successfully refreshed token for connector ${connectorId} (${platform})`);
  }
}

export const tokenRefreshService = new TokenRefreshService();
