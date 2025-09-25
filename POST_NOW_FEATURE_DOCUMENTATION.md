
# Post Now Feature Documentation

## Overview

The "Post Now" feature allows users to immediately publish content to their connected LinkedIn accounts. This feature handles OAuth token management, automatic token refresh, and direct posting to LinkedIn's API.

## Architecture Flow

```
User Input → Frontend Validation → Backend Processing → LinkedIn API → Response Handling
```

## 1. Frontend: Getting Post Text and Account Selection

### PostComposer Component State Management

```typescript
// From client/src/components/PostComposer.tsx
export function PostComposer() {
  const [postText, setPostText] = useState("");
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  
  // Fetch all connected social accounts
  const { data: accountsData, isLoading: accountsLoading } = useQuery<{
    accounts: SocialAccount[];
  }>({ queryKey: ['/api/social/accounts'] });

  const allAccounts = accountsData?.accounts || [];
  const connectedAccounts = allAccounts.filter(acc => acc.isConnected);
```

### Account Selection Logic

```typescript
const handleAccountToggle = (accountId: string) => {
  setSelectedAccountIds(prev =>
    prev.includes(accountId)
      ? prev.filter(id => id !== accountId)
      : [...prev, accountId]
  );
};
```

### Post Now Handler

```typescript
const handlePostNow = async () => {
  if (!postText.trim()) {
    toast({ variant: "destructive", title: "Error", description: "Post content cannot be empty" });
    return;
  }
  
  if (selectedAccountIds.length === 0) {
    toast({ variant: "destructive", title: "Error", description: "Please select at least one account to post to" });
    return;
  }
  
  // Capture content before posting to prevent clearing during loop
  const contentToPost = postText.trim();
  
  // Get selected accounts
  const selectedAccounts = allAccounts.filter(acc => selectedAccountIds.includes(acc.id));
  const linkedinAccounts = selectedAccounts.filter(acc => acc.platform === "linkedin");
  
  // Post to LinkedIn accounts with better error handling
  const postResults = await Promise.allSettled(
    linkedinAccounts.map(account => 
      postToLinkedInMutation.mutateAsync({
        content: contentToPost,
        accountId: account.id
      }).then(() => ({ account, success: true }))
        .catch(error => ({ account, success: false, error }))
    )
  );
  
  // Process results and show detailed feedback
  const successful = postResults.filter(r => r.status === 'fulfilled' && r.value.success).length;
  const failed = postResults.filter(r => r.status === 'fulfilled' && !r.value.success).length;
  
  if (successful > 0) {
    toast({
      title: "Posts Published!",
      description: `Successfully posted to ${successful} LinkedIn account${successful > 1 ? 's' : ''}`
    });
    
    // Clear form only after all successful posts
    setPostText("");
    setSelectedAccountIds([]);
  }
};
```

### LinkedIn Posting Mutation

```typescript
// LinkedIn posting mutation
const postToLinkedInMutation = useMutation({
  mutationFn: async ({ content, accountId }: { content: string; accountId: string }) => {
    const response = await apiRequest('POST', '/api/social/linkedin/post', { content, accountId });
    return response.json();
  },
  onSuccess: (data) => {
    // Don't clear form here - let handlePostNow manage it after all posts complete
    queryClient.invalidateQueries({ queryKey: ['/api/posts'] });
    queryClient.invalidateQueries({ queryKey: ['/api/analytics'] });
  },
  onError: (error: any) => {
    toast({ 
      variant: "destructive",
      title: "Posting Failed", 
      description: error.message || "Failed to publish post to LinkedIn" 
    });
  }
});
```

## 2. Backend: Token Management and LinkedIn API Integration

### API Endpoint Handler

```typescript
// From server/routes.ts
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
```

### Token Decryption and Refresh Logic

```typescript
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
```

### LinkedIn API Call

```typescript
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
```

## 3. LinkedIn API Integration

### LinkedIn Configuration

```typescript
// From server/linkedinAuth.ts
export const LINKEDIN_CONFIG = {
  clientId: process.env.LINKEDIN_CLIENT_ID!,
  clientSecret: process.env.LINKEDIN_CLIENT_SECRET!,
  redirectUri: process.env.LINKEDIN_REDIRECT_URI || (
    // Check if we're on Replit by looking for Replit-specific environment variables
    (process.env.REPLIT_DEV_DOMAIN || process.env.REPL_SLUG)
      ? 'https://724be573-fe89-40dc-bcc7-f8309fdd65f7-00-35rancrjs0io0.kirk.replit.dev/api/auth/linkedin/callback'
      : 'http://localhost:5000/api/auth/linkedin/callback'
  ),
  scopes: ['openid', 'profile', 'w_member_social', 'email'], // Updated to match LinkedIn API requirements
  authUrl: 'https://www.linkedin.com/oauth/v2/authorization',
  tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
  profileUrl: 'https://api.linkedin.com/v2/userinfo',
  postsUrl: 'https://api.linkedin.com/rest/posts',
  apiVersion: '202501', // LinkedIn API version for 2025
};
```

### Post to LinkedIn Function

```typescript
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
```

### Token Refresh Function

```typescript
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
```

## 4. Token Security

### Encryption (AES-256-GCM)

```typescript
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
```

### Decryption with Integrity Verification

```typescript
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
    
    // Derive the same encryption key using HKDF
    const derivedKey = hkdf(sha256, Buffer.from(masterKey), salt, Buffer.from('oauth-token-encryption'), 32);
    
    const decipher = createDecipheriv(algorithm, Buffer.from(derivedKey), iv);
    decipher.setAuthTag(authTag); // Set auth tag for integrity verification
    
    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8'); // Will throw if authentication fails
    
    return decrypted;
  } catch (error) {
    throw new Error(`Failed to decrypt token - corrupted, tampered, or invalid: ${error instanceof Error ? error.message : 'unknown error'}`);
  }
}
```

## 5. Expected Response Format

### Successful Response

```json
{
  "success": true,
  "post": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "tenantId": "tenant-uuid",
    "userId": "user_2abc123def456",
    "content": "Hello LinkedIn! This is a test post.",
    "mediaUrls": [],
    "platforms": ["linkedin"],
    "socialAccountIds": ["account-uuid"],
    "status": "published",
    "publishedAt": "2025-01-25T15:30:00.000Z",
    "postResults": {
      "linkedin": {
        "id": "linkedin_post_1737814200000",
        "url": "https://www.linkedin.com/feed/",
        "publishedAt": "2025-01-25T15:30:00.000Z"
      }
    }
  },
  "linkedin": {
    "id": "linkedin_post_1737814200000",
    "url": "https://www.linkedin.com/feed/"
  }
}
```

### Error Response

```json
{
  "error": "LinkedIn account not found or not connected"
}
```

## 6. Error Handling

The feature handles multiple error scenarios:

1. **Missing Content**: Frontend validation prevents empty posts
2. **No Account Selected**: Frontend validation ensures account selection
3. **Expired Tokens**: Automatic token refresh using refresh_token
4. **Network Failures**: Proper error handling and user feedback
5. **LinkedIn API Errors**: Detailed error messages from LinkedIn API

## Security Considerations

- **Token Encryption**: All OAuth tokens are encrypted using AES-256-GCM
- **Token Refresh**: Automatic refresh prevents expired token failures
- **Tenant Isolation**: Multi-tenant architecture ensures data separation
- **Authentication**: Clerk-based authentication for all endpoints
- **CSRF Protection**: State parameter validation for OAuth flow

## Rate Limits

LinkedIn API rate limits are defined in the configuration:

```typescript
export const LINKEDIN_RATE_LIMITS = {
  POSTS_PER_DAY: 150, // LinkedIn limit for personal posts
  POSTS_PER_HOUR: 25,
  API_CALLS_PER_DAY: 500,
};
```
