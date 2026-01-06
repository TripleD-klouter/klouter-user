// LinkedIn OAuth 2.0 integration for social media posting
// Reference: Web search results on LinkedIn OAuth 2025 specifications

import { randomBytes, createCipheriv, createDecipheriv } from 'crypto';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import jwt from 'jsonwebtoken';

// LinkedIn OAuth 2.0 configuration
export const LINKEDIN_CONFIG = {
  clientId: process.env.LINKEDIN_CLIENT_ID!,
  clientSecret: process.env.LINKEDIN_CLIENT_SECRET!,
  redirectUri: process.env.LINKEDIN_REDIRECT_URI || (
    // In production deployment, use REPL_SLUG to construct URL
    process.env.REPL_SLUG 
      ? `https://${process.env.REPL_SLUG}.replit.app/api/auth/linkedin/callback`
      : (process.env.REPLIT_DEV_DOMAIN 
          ? `https://${process.env.REPLIT_DEV_DOMAIN}/api/auth/linkedin/callback`
          : 'http://localhost:5000/api/auth/linkedin/callback')
  ),
  scopes: ['openid', 'profile', 'w_member_social', 'email'], // Updated to match LinkedIn API requirements
  authUrl: 'https://www.linkedin.com/oauth/v2/authorization',
  tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
  profileUrl: 'https://api.linkedin.com/v2/userinfo',
  postsUrl: 'https://api.linkedin.com/rest/posts',
  apiVersion: '202501', // LinkedIn API version for 2025
};

// LinkedIn OAuth URLs and state management
export function generateLinkedInAuthUrl(): { url: string; state: string } {
  // Generate secure random state for CSRF protection
  const state = randomBytes(32).toString('hex');
  
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: LINKEDIN_CONFIG.clientId,
    redirect_uri: LINKEDIN_CONFIG.redirectUri,
    state,
    scope: LINKEDIN_CONFIG.scopes.join(' '),
    prompt: 'consent',
  });

  const url = `${LINKEDIN_CONFIG.authUrl}?${params.toString()}`;
  return { url, state };
}

// Exchange authorization code for access token
export async function exchangeCodeForToken(code: string): Promise<{
  access_token: string;
  expires_in: number;
  refresh_token?: string;
}> {
  const response = await fetch(LINKEDIN_CONFIG.tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: LINKEDIN_CONFIG.redirectUri,
      client_id: LINKEDIN_CONFIG.clientId,
      client_secret: LINKEDIN_CONFIG.clientSecret,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`LinkedIn token exchange failed: ${error}`);
  }

  return response.json();
}

// Get LinkedIn user profile information
export async function getLinkedInProfile(accessToken: string): Promise<{
  sub: string; // LinkedIn user ID
  name: string;
  given_name: string;
  family_name: string;
  picture: string;
  email: string;
}> {
  const response = await fetch(LINKEDIN_CONFIG.profileUrl, {
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'LinkedIn-Version': LINKEDIN_CONFIG.apiVersion,
    },
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`LinkedIn profile fetch failed: ${error}`);
  }

  return response.json();
}

// Post to LinkedIn using the Posts API (2025)
export async function postToLinkedIn(accessToken: string, content: {
  text: string;
  personId: string;
  mediaUrls?: string[];
}): Promise<{ id: string; url: string }> {
  // Handle URN - if already a full URN, use it; otherwise prepend prefix
  const authorUrn = content.personId.startsWith('urn:li:') 
    ? content.personId 
    : `urn:li:person:${content.personId}`;
    
  const postData: any = {
    author: authorUrn,
    commentary: content.text,
    visibility: 'PUBLIC',
    distribution: {
      feedDistribution: 'MAIN_FEED'
    },
    lifecycleState: 'PUBLISHED'
  };

  // Add media content if provided
  if (content.mediaUrls && content.mediaUrls.length > 0) {
    // For now, implement URL sharing - full media upload requires additional API calls
    if (content.mediaUrls.length === 1 && isValidUrl(content.mediaUrls[0])) {
      postData.content = {
        article: {
          source: content.mediaUrls[0],
          title: 'Shared Content',
          description: 'Content shared via Klouter'
        }
      };
    }
  }

  const response = await fetch(LINKEDIN_CONFIG.postsUrl, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'X-Restli-Protocol-Version': '2.0.0',
      'LinkedIn-Version': LINKEDIN_CONFIG.apiVersion,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(postData),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`LinkedIn post failed: ${error}`);
  }

  // Check if response has content to parse
  const contentLength = response.headers.get('content-length');
  const hasContent = contentLength && parseInt(contentLength) > 0;
  
  let result: any = {};
  if (hasContent) {
    try {
      const responseText = await response.text();
      if (responseText.trim()) {
        result = JSON.parse(responseText);
      }
    } catch (jsonError) {
      console.log('LinkedIn API returned non-JSON response, but posting appears successful');
    }
  }
  
  // LinkedIn posting successful - generate response
  return {
    id: result.id || `linkedin_post_${Date.now()}`,
    url: result.id ? `https://www.linkedin.com/feed/update/${result.id}/` : 'https://www.linkedin.com/feed/'
  };
}

// CRITICAL FIX: Secure AES-256-GCM encryption for OAuth tokens with HKDF and authentication
export function encryptToken(token: string): string {
  const masterKey = process.env.JWT_SECRET!;
  const algorithm = 'aes-256-gcm';
  const iv = randomBytes(12); // 96-bit IV for GCM
  const salt = randomBytes(16); // Random salt for HKDF
  
  // Derive encryption key using HKDF (proper KDF)
  const derivedKey = hkdf(sha256, Buffer.from(masterKey), salt, Buffer.from('oauth-token-encryption'), 32);
  
  const cipher = createCipheriv(algorithm, Buffer.from(derivedKey), iv);
  
  let encrypted = cipher.update(token, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  
  // Get authentication tag for integrity verification
  const authTag = cipher.getAuthTag();
  
  // Return: salt:iv:encrypted:authTag (all authenticated)
  return salt.toString('hex') + ':' + iv.toString('hex') + ':' + encrypted + ':' + authTag.toString('hex');
}

// CRITICAL FIX: Secure AES-256-GCM decryption with integrity verification
export function decryptToken(encryptedToken: string): string {
  const masterKey = process.env.JWT_SECRET!;
  const algorithm = 'aes-256-gcm';
  
  try {
    const parts = encryptedToken.split(':');
    if (parts.length !== 4) {
      throw new Error('Invalid encrypted token format - expected salt:iv:encrypted:authTag');
    }
    
    const [saltHex, ivHex, encryptedHex, authTagHex] = parts;
    const salt = Buffer.from(saltHex, 'hex');
    const iv = Buffer.from(ivHex, 'hex');
    const encrypted = encryptedHex;
    const authTag = Buffer.from(authTagHex, 'hex');
    
    // Validate auth tag length to prevent tag truncation attacks
    if (authTag.length !== 16) {
      throw new Error('Invalid authentication tag length - expected 16 bytes');
    }
    
    // Derive the same encryption key using HKDF
    const derivedKey = hkdf(sha256, Buffer.from(masterKey), salt, Buffer.from('oauth-token-encryption'), 32);
    
    const decipher = createDecipheriv(algorithm, Buffer.from(derivedKey), iv, { authTagLength: 16 });
    decipher.setAuthTag(authTag); // Set auth tag for integrity verification
    
    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8'); // Will throw if authentication fails
    
    return decrypted;
  } catch (error) {
    throw new Error(`Failed to decrypt token - corrupted, tampered, or invalid: ${error instanceof Error ? error.message : 'unknown error'}`);
  }
}

// Validate if a string is a valid URL
function isValidUrl(string: string): boolean {
  try {
    new URL(string);
    return true;
  } catch {
    return false;
  }
}

// CRITICAL: Refresh LinkedIn access token using refresh_token
export async function refreshLinkedInToken(refreshToken: string): Promise<{
  access_token: string;
  expires_in: number;
  refresh_token?: string;
}> {
  const response = await fetch(LINKEDIN_CONFIG.tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: LINKEDIN_CONFIG.clientId,
      client_secret: LINKEDIN_CONFIG.clientSecret,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`LinkedIn token refresh failed: ${error}`);
  }

  return response.json();
}

// Check if access token is expired or will expire soon (within 5 minutes)
export function isTokenExpired(expiresAt: Date): boolean {
  const now = new Date();
  const fiveMinutesFromNow = new Date(now.getTime() + 5 * 60 * 1000);
  return expiresAt <= fiveMinutesFromNow;
}

// LinkedIn API rate limiting helper
export const LINKEDIN_RATE_LIMITS = {
  POSTS_PER_DAY: 150, // LinkedIn limit for personal posts
  POSTS_PER_HOUR: 25,
  API_CALLS_PER_DAY: 500,
};