import { OAuthProvider, OAuthConfig, OAuthTokens, SocialProfile, PostContent, PostResult } from './OAuthProvider';

export class FacebookProvider extends OAuthProvider {
  constructor(config: OAuthConfig) {
    super(config, 'facebook');
  }

  protected addCustomAuthParams(params: URLSearchParams): void {
    params.set('scope', params.get('scope')?.replace(/ /g, ',') || '');
  }

  async exchangeCodeForToken(code: string): Promise<OAuthTokens> {
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      code,
      redirect_uri: this.config.redirectUri,
    });

    const response = await fetch(`${this.config.tokenUrl}?${params.toString()}`, {
      method: 'GET',
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Facebook token exchange failed: ${error}`);
    }

    const data = await response.json();

    const longLivedTokenResponse = await fetch(
      `https://graph.facebook.com/v18.0/oauth/access_token?` +
      new URLSearchParams({
        grant_type: 'fb_exchange_token',
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        fb_exchange_token: data.access_token,
      }).toString()
    );

    const longLivedData = await longLivedTokenResponse.json();

    return {
      access_token: this.encryptToken(longLivedData.access_token),
      refresh_token: this.encryptToken(longLivedData.access_token),
      expires_in: longLivedData.expires_in || 5184000,
      scope: this.config.scopes.join(' '),
    };
  }

  async refreshAccessToken(currentToken: string): Promise<OAuthTokens> {
    const params = new URLSearchParams({
      grant_type: 'fb_exchange_token',
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      fb_exchange_token: currentToken,
    });

    const response = await fetch(`https://graph.facebook.com/v18.0/oauth/access_token?${params.toString()}`, {
      method: 'GET',
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Facebook token refresh failed: ${error}`);
    }

    const data = await response.json();
    return {
      access_token: data.access_token,
      refresh_token: data.access_token,
      expires_in: data.expires_in || 5184000,
      scope: this.config.scopes.join(' '),
    };
  }

  async discoverProfiles(accessToken: string): Promise<SocialProfile[]> {
    const profiles: SocialProfile[] = [];

    const meResponse = await fetch(
      `https://graph.facebook.com/v18.0/me/accounts?fields=id,name,access_token,instagram_business_account{id,username,name,profile_picture_url,followers_count}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (!meResponse.ok) {
      throw new Error('Failed to fetch Facebook pages');
    }

    const meData = await meResponse.json();

    for (const page of meData.data || []) {
      profiles.push({
        platform: 'facebook',
        account_type: 'page',
        profile_id: page.id,
        profile_name: page.name,
        profile_handle: page.id,
        profile_url: `https://www.facebook.com/${page.id}`,
        avatar_url: `https://graph.facebook.com/${page.id}/picture?type=large`,
        follower_count: undefined,
        can_post: true,
        metadata: {
          page_access_token: this.encryptToken(page.access_token),
        },
      });

      if (page.instagram_business_account) {
        const ig = page.instagram_business_account;
        profiles.push({
          platform: 'instagram',
          account_type: 'business',
          profile_id: ig.id,
          profile_name: ig.name || ig.username,
          profile_handle: ig.username,
          profile_url: `https://www.instagram.com/${ig.username}`,
          avatar_url: ig.profile_picture_url || undefined,
          follower_count: ig.followers_count || undefined,
          can_post: true,
          metadata: {
            facebook_page_id: page.id,
            page_access_token: this.encryptToken(page.access_token),
          },
        });
      }
    }

    return profiles;
  }

  async post(accessToken: string, profileId: string, content: PostContent): Promise<PostResult> {
    const pageAccessToken = content.metadata?.page_access_token 
      ? this.decryptToken(content.metadata.page_access_token) 
      : accessToken;

    const isInstagram = !!content.metadata?.facebook_page_id;
    
    if (isInstagram) {
      const result = await this.postToInstagram(
        pageAccessToken, 
        profileId,
        content.text, 
        content.mediaUrls
      );
      return { ...result, platform: 'instagram' };
    } else {
      const result = await this.postToFacebook(
        pageAccessToken, 
        profileId, 
        content.text, 
        content.mediaUrls
      );
      return { ...result, platform: 'facebook' };
    }
  }

  private async postToFacebook(accessToken: string, pageId: string, message: string, mediaUrls?: string[]): Promise<{ id: string; url: string }> {
    const endpoint = `https://graph.facebook.com/v18.0/${pageId}/feed`;
    
    const body: any = { message };
    
    if (mediaUrls && mediaUrls.length > 0) {
      body.link = mediaUrls[0];
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Facebook post failed: ${error}`);
    }

    const data = await response.json();

    return {
      id: data.id,
      url: `https://www.facebook.com/${data.id}`,
    };
  }

  private async postToInstagram(accessToken: string, igUserId: string, caption: string, mediaUrls?: string[]): Promise<{ id: string; url: string }> {
    if (!mediaUrls || mediaUrls.length === 0) {
      throw new Error('Instagram posts require at least one image or video');
    }

    const mediaType = mediaUrls[0].match(/\.(mp4|mov)$/i) ? 'VIDEO' : 'IMAGE';
    const mediaUrl = mediaUrls[0];

    const containerResponse = await fetch(
      `https://graph.facebook.com/v18.0/${igUserId}/media`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          [mediaType === 'VIDEO' ? 'video_url' : 'image_url']: mediaUrl,
          caption,
          media_type: mediaType,
        }),
      }
    );

    if (!containerResponse.ok) {
      const error = await containerResponse.text();
      throw new Error(`Instagram container creation failed: ${error}`);
    }

    const containerData = await containerResponse.json();
    const creationId = containerData.id;

    if (mediaType === 'VIDEO') {
      await this.waitForVideoProcessing(accessToken, creationId);
    }

    const publishResponse = await fetch(
      `https://graph.facebook.com/v18.0/${igUserId}/media_publish`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          creation_id: creationId,
        }),
      }
    );

    if (!publishResponse.ok) {
      const error = await publishResponse.text();
      throw new Error(`Instagram publish failed: ${error}`);
    }

    const publishData = await publishResponse.json();

    return {
      id: publishData.id,
      url: `https://www.instagram.com/p/${publishData.id}`,
    };
  }

  private async waitForVideoProcessing(accessToken: string, creationId: string, maxAttempts: number = 30): Promise<void> {
    for (let i = 0; i < maxAttempts; i++) {
      const statusResponse = await fetch(
        `https://graph.facebook.com/v18.0/${creationId}?fields=status_code`,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
          },
        }
      );

      const statusData = await statusResponse.json();

      if (statusData.status_code === 'FINISHED') {
        return;
      } else if (statusData.status_code === 'ERROR') {
        throw new Error('Video processing failed');
      }

      await new Promise(resolve => setTimeout(resolve, 2000));
    }

    throw new Error('Video processing timeout');
  }
}
