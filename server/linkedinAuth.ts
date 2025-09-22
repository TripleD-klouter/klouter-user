// LinkedIn OAuth 2.0 integration for social media posting
// Reference: Web search results on LinkedIn OAuth 2025 specifications

import { randomBytes, createCipheriv, createDecipheriv } from 'crypto';
import jwt from 'jsonwebtoken';

// LinkedIn OAuth 2.0 configuration
export const LINKEDIN_CONFIG = {
  clientId: process.env.LINKEDIN_CLIENT_ID!,
  clientSecret: process.env.LINKEDIN_CLIENT_SECRET!,
  redirectUri: process.env.NODE_ENV === 'development' 
    ? 'http://localhost:5000/api/auth/linkedin/callback'
    : 'https://your-domain.replit.app/api/auth/linkedin/callback',
  scopes: ['openid', 'profile', 'w_member_social'], // Required scopes for posting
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
  const postData: any = {
    author: `urn:li:person:${content.personId}`,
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

  const result = await response.json();
  
  // LinkedIn returns the post ID in the response
  return {
    id: result.id || 'unknown',
    url: `https://www.linkedin.com/feed/update/${result.id}/` || '#'
  };
}

// FIXED: Real AES encryption for OAuth tokens (not JWT signing!)
export function encryptToken(token: string): string {
  const secret = process.env.JWT_SECRET!;
  const algorithm = 'aes-256-ctr';
  const iv = randomBytes(16);
  
  // Create a 32-byte key from the secret
  const key = Buffer.from(secret.padEnd(32, '0').slice(0, 32));
  const cipher = createCipheriv(algorithm, key, iv);
  
  let encrypted = cipher.update(token, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  
  // Prepend IV to encrypted data
  return iv.toString('hex') + ':' + encrypted;
}

// FIXED: Real AES decryption for OAuth tokens
export function decryptToken(encryptedToken: string): string {
  const secret = process.env.JWT_SECRET!;
  const algorithm = 'aes-256-ctr';
  
  try {
    const parts = encryptedToken.split(':');
    if (parts.length !== 2) {
      throw new Error('Invalid encrypted token format');
    }
    
    const iv = Buffer.from(parts[0], 'hex');
    const encrypted = parts[1];
    
    // Create a 32-byte key from the secret
    const key = Buffer.from(secret.padEnd(32, '0').slice(0, 32));
    const decipher = createDecipheriv(algorithm, key, iv);
    
    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    
    return decrypted;
  } catch (error) {
    throw new Error('Failed to decrypt token - corrupted or invalid');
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

// LinkedIn API rate limiting helper
export const LINKEDIN_RATE_LIMITS = {
  POSTS_PER_DAY: 150, // LinkedIn limit for personal posts
  POSTS_PER_HOUR: 25,
  API_CALLS_PER_DAY: 500,
};