import { OAuthProvider, OAuthConfig, OAuthTokens, SocialProfile, PostContent, PostResult } from './OAuthProvider';

export class LinkedInProvider extends OAuthProvider {
  private apiVersion = '202501';
  
  constructor() {
    const config: OAuthConfig = {
      clientId: process.env.LINKEDIN_CLIENT_ID!,
      clientSecret: process.env.LINKEDIN_CLIENT_SECRET!,
      redirectUri: process.env.LINKEDIN_REDIRECT_URI || (
        process.env.REPL_SLUG 
          ? `https://${process.env.REPL_SLUG}.replit.app/api/auth/linkedin/callback`
          : (process.env.REPLIT_DEV_DOMAIN 
              ? `https://${process.env.REPLIT_DEV_DOMAIN}/api/auth/linkedin/callback`
              : 'http://localhost:5000/api/auth/linkedin/callback')
      ),
      scopes: ['openid', 'profile', 'w_member_social', 'email'],
      authUrl: 'https://www.linkedin.com/oauth/v2/authorization',
      tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
    };
    
    super(config, 'linkedin');
  }

  protected addCustomAuthParams(params: URLSearchParams): void {
    params.set('prompt', 'consent');
  }

  async refreshAccessToken(refreshToken: string): Promise<OAuthTokens> {
    const params = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
    });

    const response = await fetch(this.config.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`LinkedIn token refresh failed: ${error}`);
    }

    const data = await response.json();
    return {
      access_token: data.access_token,
      expires_in: data.expires_in || 5184000,
      refresh_token: data.refresh_token,
      token_type: data.token_type,
      scope: data.scope,
    };
  }

  async discoverProfiles(accessToken: string): Promise<SocialProfile[]> {
    const profiles: SocialProfile[] = [];

    const personalProfile = await this.getPersonalProfile(accessToken);
    profiles.push(personalProfile);

    const organizationProfiles = await this.getOrganizationProfiles(accessToken);
    profiles.push(...organizationProfiles);

    return profiles;
  }

  private async getPersonalProfile(accessToken: string): Promise<SocialProfile> {
    const response = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'LinkedIn-Version': this.apiVersion,
      },
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`LinkedIn profile fetch failed: ${error}`);
    }

    const data = await response.json();
    const personUrn = `urn:li:person:${data.sub}`;

    return {
      platform: 'linkedin',
      account_type: 'personal',
      profile_id: personUrn,
      profile_name: data.name || `${data.given_name} ${data.family_name}`,
      profile_handle: data.email?.split('@')[0],
      profile_url: `https://www.linkedin.com/in/${data.sub}`,
      avatar_url: data.picture,
      can_post: true,
      metadata: {
        email: data.email,
        given_name: data.given_name,
        family_name: data.family_name,
        numeric_id: data.sub,
      },
    };
  }

  private async getOrganizationProfiles(accessToken: string): Promise<SocialProfile[]> {
    try {
      const response = await fetch('https://api.linkedin.com/v2/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&projection=(elements*(organization~(localizedName,vanityName,logoV2(original~:playableStreams))))', {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'LinkedIn-Version': this.apiVersion,
        },
      });

      if (!response.ok) {
        console.log('Organization access not available or insufficient permissions');
        return [];
      }

      const data = await response.json();
      const profiles: SocialProfile[] = [];

      if (data.elements && Array.isArray(data.elements)) {
        for (const element of data.elements) {
          const org = element['organization~'];
          if (org && element.organization) {
            const orgUrn = element.organization;
            const numericId = orgUrn.split(':').pop();
            
            profiles.push({
              platform: 'linkedin',
              account_type: 'company',
              profile_id: orgUrn,
              profile_name: org.localizedName || 'Unknown Organization',
              profile_handle: org.vanityName,
              profile_url: org.vanityName ? `https://www.linkedin.com/company/${org.vanityName}` : undefined,
              avatar_url: org.logoV2?.['original~']?.elements?.[0]?.identifiers?.[0]?.identifier,
              can_post: true,
              metadata: {
                role: element.role,
                state: element.state,
                numeric_id: numericId,
              },
            });
          }
        }
      }

      return profiles;
    } catch (error) {
      console.error('Error fetching organization profiles:', error);
      return [];
    }
  }

  async post(accessToken: string, profileId: string, content: PostContent): Promise<PostResult> {
    const postData: any = {
      author: profileId,
      commentary: content.text,
      visibility: 'PUBLIC',
      distribution: {
        feedDistribution: 'MAIN_FEED'
      },
      lifecycleState: 'PUBLISHED'
    };

    if (content.mediaUrls && content.mediaUrls.length > 0 && this.isValidUrl(content.mediaUrls[0])) {
      postData.content = {
        article: {
          source: content.mediaUrls[0],
          title: 'Shared Content',
          description: content.metadata?.description || 'Content shared via Social Media Manager'
        }
      };
    }

    const response = await fetch('https://api.linkedin.com/rest/posts', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'X-Restli-Protocol-Version': '2.0.0',
        'LinkedIn-Version': this.apiVersion,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(postData),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`LinkedIn post failed: ${error}`);
    }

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
    
    return {
      id: result.id || `linkedin_post_${Date.now()}`,
      url: result.id ? `https://www.linkedin.com/feed/update/${result.id}/` : 'https://www.linkedin.com/feed/',
      platform: 'linkedin',
    };
  }

  private isValidUrl(string: string): boolean {
    try {
      new URL(string);
      return true;
    } catch {
      return false;
    }
  }
}
