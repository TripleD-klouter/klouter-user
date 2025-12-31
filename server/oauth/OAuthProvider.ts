import { randomBytes, createCipheriv, createDecipheriv } from 'crypto';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';

export interface OAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes: string[];
  authUrl: string;
  tokenUrl: string;
}

export interface OAuthTokens {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  token_type?: string;
  scope?: string;
}

export interface SocialProfile {
  platform: string;
  account_type: 'personal' | 'company' | 'page' | 'business';
  profile_id: string;
  profile_name: string;
  profile_handle?: string;
  profile_url?: string;
  avatar_url?: string;
  follower_count?: number;
  can_post: boolean;
  metadata?: Record<string, any>;
}

export interface PostContent {
  text: string;
  mediaUrls?: string[];
  metadata?: Record<string, any>;
}

export interface PostResult {
  id: string;
  url: string;
  platform: string;
}

export abstract class OAuthProvider {
  protected config: OAuthConfig;
  protected platform: string;

  constructor(config: OAuthConfig, platform: string) {
    this.config = config;
    this.platform = platform;
  }

  generateAuthUrl(): { url: string; state: string } {
    const state = randomBytes(32).toString('hex');
    
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      state,
      scope: this.config.scopes.join(' '),
    });

    this.addCustomAuthParams(params);

    const url = `${this.config.authUrl}?${params.toString()}`;
    return { url, state };
  }

  async exchangeCodeForToken(code: string): Promise<OAuthTokens> {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.config.redirectUri,
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
    });

    this.addCustomTokenParams(body);

    const response = await fetch(this.config.tokenUrl, {
      method: 'POST',
      headers: this.getTokenRequestHeaders(),
      body,
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`${this.platform} token exchange failed: ${error}`);
    }

    return response.json();
  }

  async refreshToken(refreshToken: string): Promise<OAuthTokens> {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
    });

    const response = await fetch(this.config.tokenUrl, {
      method: 'POST',
      headers: this.getTokenRequestHeaders(),
      body,
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`${this.platform} token refresh failed: ${error}`);
    }

    return response.json();
  }

  encryptToken(token: string): string {
    const masterKey = process.env.JWT_SECRET!;
    const algorithm = 'aes-256-gcm';
    const iv = randomBytes(12);
    const salt = randomBytes(16);
    
    const derivedKey = hkdf(sha256, Buffer.from(masterKey), salt, Buffer.from('oauth-token-encryption'), 32);
    
    const cipher = createCipheriv(algorithm, Buffer.from(derivedKey), iv);
    
    let encrypted = cipher.update(token, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    const authTag = cipher.getAuthTag();
    
    return salt.toString('hex') + ':' + iv.toString('hex') + ':' + encrypted + ':' + authTag.toString('hex');
  }

  decryptToken(encryptedToken: string): string {
    const masterKey = process.env.JWT_SECRET!;
    const algorithm = 'aes-256-gcm';
    
    try {
      const parts = encryptedToken.split(':');
      if (parts.length !== 4) {
        throw new Error('Invalid encrypted token format');
      }
      
      const [saltHex, ivHex, encryptedHex, authTagHex] = parts;
      const salt = Buffer.from(saltHex, 'hex');
      const iv = Buffer.from(ivHex, 'hex');
      const authTag = Buffer.from(authTagHex, 'hex');
      
      const derivedKey = hkdf(sha256, Buffer.from(masterKey), salt, Buffer.from('oauth-token-encryption'), 32);
      
      const decipher = createDecipheriv(algorithm, Buffer.from(derivedKey), iv, { authTagLength: 16 });
      decipher.setAuthTag(authTag);
      
      let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      
      return decrypted;
    } catch (error) {
      throw new Error(`Failed to decrypt token: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
  }

  isTokenExpired(expiresAt: Date): boolean {
    const now = new Date();
    const fiveMinutesFromNow = new Date(now.getTime() + 5 * 60 * 1000);
    return expiresAt <= fiveMinutesFromNow;
  }

  protected addCustomAuthParams(params: URLSearchParams): void {
  }

  protected addCustomTokenParams(params: URLSearchParams): void {
  }

  protected getTokenRequestHeaders(): Record<string, string> {
    return {
      'Content-Type': 'application/x-www-form-urlencoded',
    };
  }

  abstract discoverProfiles(accessToken: string): Promise<SocialProfile[]>;

  abstract post(accessToken: string, profileId: string, content: PostContent): Promise<PostResult>;
}
