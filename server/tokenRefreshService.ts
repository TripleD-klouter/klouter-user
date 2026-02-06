import { storage } from './storage';
import { ProviderFactory } from './oauth/ProviderFactory';
import { OAuthProvider } from './oauth/OAuthProvider';
import { acquireLock, releaseLock, renewLock } from './redis';

const BATCH_SIZE = parseInt(process.env.TOKEN_REFRESH_BATCH_SIZE || '50', 10);
const BATCH_DELAY_MS = parseInt(process.env.TOKEN_REFRESH_BATCH_DELAY_MS || '2000', 10);
const CONCURRENCY = parseInt(process.env.TOKEN_REFRESH_CONCURRENCY || '5', 10);
const LOCK_KEY = 'lock:token_refresh';
const LOCK_TTL_SECONDS = 600;
const LOCK_RENEWAL_INTERVAL_MS = 120000;

export class TokenRefreshService {
  private isRunning = false;
  private intervalId: NodeJS.Timeout | null = null;
  private isProcessing = false;

  start(intervalMinutes: number = 60) {
    if (this.isRunning) {
      console.log('[TokenRefresh] Service is already running');
      return;
    }

    this.isRunning = true;
    console.log(`[TokenRefresh] Starting service (interval: ${intervalMinutes}m, batch: ${BATCH_SIZE}, concurrency: ${CONCURRENCY})`);

    this.intervalId = setInterval(async () => {
      if (this.isProcessing) {
        console.log('[TokenRefresh] Skipping cycle - previous run still in progress');
        return;
      }
      await this.refreshExpiringTokens();
    }, intervalMinutes * 60 * 1000);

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
    this.isProcessing = false;
    console.log('[TokenRefresh] Service stopped');
  }

  async refreshExpiringTokens() {
    if (this.isProcessing) {
      console.log('[TokenRefresh] Already processing, skipping');
      return;
    }

    const lockValue = await acquireLock(LOCK_KEY, LOCK_TTL_SECONDS);
    if (!lockValue) {
      console.log('[TokenRefresh] Another instance holds the lock, skipping');
      return;
    }

    this.isProcessing = true;
    const startTime = Date.now();
    let totalProcessed = 0;
    let totalSuccess = 0;
    let totalFailed = 0;

    const renewalTimer = setInterval(async () => {
      const renewed = await renewLock(LOCK_KEY, lockValue, LOCK_TTL_SECONDS);
      if (!renewed) {
        console.warn('[TokenRefresh] Lock renewal failed - another instance may take over');
      }
    }, LOCK_RENEWAL_INTERVAL_MS);

    try {
      let connectors = await this.fetchConnectorsWithRetry();

      if (connectors.length === 0) {
        console.log('[TokenRefresh] No tokens need refreshing');
        return;
      }

      console.log(`[TokenRefresh] Found ${connectors.length} connectors needing refresh`);

      for (let batchStart = 0; batchStart < connectors.length; batchStart += BATCH_SIZE) {
        const batch = connectors.slice(batchStart, batchStart + BATCH_SIZE);
        const batchNum = Math.floor(batchStart / BATCH_SIZE) + 1;
        const totalBatches = Math.ceil(connectors.length / BATCH_SIZE);
        
        console.log(`[TokenRefresh] Processing batch ${batchNum}/${totalBatches} (${batch.length} connectors)`);

        const results = await this.processBatchWithConcurrency(batch);
        
        for (const result of results) {
          totalProcessed++;
          if (result.success) {
            totalSuccess++;
          } else {
            totalFailed++;
          }
        }

        if (batchStart + BATCH_SIZE < connectors.length) {
          await new Promise(resolve => setTimeout(resolve, BATCH_DELAY_MS));
        }
      }
    } catch (error) {
      console.error('[TokenRefresh] Critical error in refresh cycle:', error);
    } finally {
      clearInterval(renewalTimer);
      this.isProcessing = false;
      await releaseLock(LOCK_KEY, lockValue);
      const duration = ((Date.now() - startTime) / 1000).toFixed(1);
      console.log(`[TokenRefresh] Cycle complete in ${duration}s: ${totalSuccess} success, ${totalFailed} failed, ${totalProcessed} total`);
    }
  }

  private async fetchConnectorsWithRetry(): Promise<Awaited<ReturnType<typeof storage.getConnectorsNeedingRefresh>>> {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        return await storage.getConnectorsNeedingRefresh(24);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        const isConnectionError = msg.includes('connection') || msg.includes('08006') || msg.includes('authentication');
        
        if (isConnectionError && attempt < 3) {
          const delay = attempt * 5000;
          console.log(`[TokenRefresh] DB connection failed, retrying in ${delay / 1000}s (attempt ${attempt}/3)`);
          await new Promise(resolve => setTimeout(resolve, delay));
        } else {
          throw error;
        }
      }
    }
    return [];
  }

  private async processBatchWithConcurrency(
    batch: Awaited<ReturnType<typeof storage.getConnectorsNeedingRefresh>>
  ): Promise<{ connectorId: string; success: boolean; error?: string }[]> {
    const results: { connectorId: string; success: boolean; error?: string }[] = [];
    
    for (let i = 0; i < batch.length; i += CONCURRENCY) {
      const chunk = batch.slice(i, i + CONCURRENCY);
      
      const chunkResults = await Promise.allSettled(
        chunk.map(connector => this.refreshSingleConnector(connector))
      );

      for (let j = 0; j < chunkResults.length; j++) {
        const result = chunkResults[j];
        const connector = chunk[j];
        
        if (result.status === 'fulfilled') {
          results.push({ connectorId: connector.id, success: true });
        } else {
          const errorMsg = result.reason instanceof Error ? result.reason.message : String(result.reason);
          results.push({ connectorId: connector.id, success: false, error: errorMsg });
          
          await this.logRefreshFailure(connector, errorMsg).catch(() => {});
        }
      }
    }

    return results;
  }

  private async refreshSingleConnector(connector: { id: string; platform: string; refreshToken: string | null; userId: string }) {
    if (!connector.refreshToken) {
      throw new Error('No refresh token available');
    }

    const provider = ProviderFactory.getProvider(connector.platform as 'linkedin' | 'twitter' | 'facebook' | 'instagram');
    if (!provider) {
      throw new Error(`No provider for platform: ${connector.platform}`);
    }

    if (!('refreshAccessToken' in provider)) {
      throw new Error(`Provider ${connector.platform} does not support token refresh`);
    }

    const decryptedRefreshToken = (provider as OAuthProvider).decryptToken(connector.refreshToken);
    
    if (decryptedRefreshToken === 'MIGRATED_PLACEHOLDER_NO_TOKEN') {
      throw new Error('Placeholder token from migration - requires reconnection');
    }

    const newTokens = await (provider as any).refreshAccessToken(decryptedRefreshToken);

    const encryptedAccessToken = (provider as OAuthProvider).encryptToken(newTokens.access_token);
    const encryptedNewRefreshToken = newTokens.refresh_token 
      ? (provider as OAuthProvider).encryptToken(newTokens.refresh_token)
      : undefined;

    const expiresAt = new Date();
    expiresAt.setSeconds(expiresAt.getSeconds() + newTokens.expires_in);

    await storage.updateConnectorTokens(
      connector.id,
      encryptedAccessToken,
      encryptedNewRefreshToken || connector.refreshToken,
      expiresAt
    );

    await this.logRefreshSuccess(connector, expiresAt).catch(() => {});
  }

  private async logRefreshSuccess(connector: { id: string; platform: string; userId: string }, expiresAt: Date) {
    try {
      const user = await storage.getUser(connector.userId);
      if (user?.currentTenantId) {
        await storage.createAuditEvent({
          tenantId: user.currentTenantId,
          userId: connector.userId,
          eventType: 'token_refreshed',
          resourceType: 'social_connector',
          resourceId: connector.id,
          metadataJson: {
            platform: connector.platform,
            expiresAt: expiresAt.toISOString(),
          },
        });
      }
    } catch (e) {
      // Non-critical: don't let audit logging failure affect refresh
    }
  }

  private async logRefreshFailure(connector: { id: string; platform: string; userId: string }, errorMsg: string) {
    try {
      console.error(`[TokenRefresh] Failed connector ${connector.id} (${connector.platform}): ${errorMsg}`);
      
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
            error: errorMsg,
          },
        });
      }
    } catch (e) {
      // Non-critical
    }
  }
}

export const tokenRefreshService = new TokenRefreshService();
