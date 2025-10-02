import { OAuthProvider, OAuthConfig, OAuthTokens, SocialProfile, PostContent, PostResult } from './OAuthProvider';
import crypto from 'crypto';

export class TwitterProvider extends OAuthProvider {
  private codeVerifier: string = '';
  
  setCodeVerifier(verifier: string) {
    this.codeVerifier = verifier;
  }
  
  constructor() {
    const config: OAuthConfig = {
      clientId: process.env.TWITTER_CLIENT_ID!,
      clientSecret: process.env.TWITTER_CLIENT_SECRET!,
      redirectUri: process.env.TWITTER_REDIRECT_URI || (
        (process.env.REPLIT_DEV_DOMAIN || process.env.REPL_SLUG)
          ? `https://${process.env.REPLIT_DEV_DOMAIN}/api/connectors/twitter/callback`
          : 'http://localhost:5000/api/connectors/twitter/callback'
      ),
      scopes: ['tweet.read', 'tweet.write', 'users.read', 'offline.access'],
      authUrl: 'https://twitter.com/i/oauth2/authorize',
      tokenUrl: 'https://api.twitter.com/2/oauth2/token',
    };
    
    super(config, 'twitter');
  }

  generateAuthUrl(): { url: string; state: string; codeVerifier?: string } {
    const state = crypto.randomBytes(32).toString('hex');
    this.codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto
      .createHash('sha256')
      .update(this.codeVerifier)
      .digest('base64url');

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      scope: this.config.scopes.join(' '),
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    const url = `${this.config.authUrl}?${params.toString()}`;
    return { url, state, codeVerifier: this.codeVerifier };
  }

  async exchangeCodeForToken(code: string): Promise<OAuthTokens> {
    const params = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.config.redirectUri,
      code_verifier: this.codeVerifier || '',
    });

    const authHeader = Buffer.from(
      `${this.config.clientId}:${this.config.clientSecret}`
    ).toString('base64');

    const response = await fetch(this.config.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': `Basic ${authHeader}`,
      },
      body: params.toString(),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Twitter token exchange failed: ${error}`);
    }

    const data = await response.json();
    return {
      access_token: data.access_token,
      expires_in: data.expires_in || 7200,
      refresh_token: data.refresh_token,
      token_type: data.token_type,
      scope: data.scope,
    };
  }

  async refreshAccessToken(refreshToken: string): Promise<OAuthTokens> {
    const params = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });

    const authHeader = Buffer.from(
      `${this.config.clientId}:${this.config.clientSecret}`
    ).toString('base64');

    const response = await fetch(this.config.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': `Basic ${authHeader}`,
      },
      body: params.toString(),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Twitter token refresh failed: ${error}`);
    }

    const data = await response.json();
    return {
      access_token: data.access_token,
      expires_in: data.expires_in || 7200,
      refresh_token: data.refresh_token,
      token_type: data.token_type,
      scope: data.scope,
    };
  }

  async discoverProfiles(accessToken: string): Promise<SocialProfile[]> {
    const response = await fetch('https://api.twitter.com/2/users/me?user.fields=profile_image_url,public_metrics,username,name', {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
      },
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Twitter profile fetch failed: ${error}`);
    }

    const { data } = await response.json();

    return [{
      platform: 'twitter',
      account_type: 'personal',
      profile_id: data.id,
      profile_name: data.name,
      profile_handle: data.username,
      profile_url: `https://twitter.com/${data.username}`,
      avatar_url: data.profile_image_url,
      follower_count: data.public_metrics?.followers_count,
      can_post: true,
      metadata: {
        following_count: data.public_metrics?.following_count,
        tweet_count: data.public_metrics?.tweet_count,
      },
    }];
  }

  async refreshToken(refreshToken: string): Promise<OAuthTokens> {
    const params = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });

    const authHeader = Buffer.from(
      `${this.config.clientId}:${this.config.clientSecret}`
    ).toString('base64');

    const response = await fetch(this.config.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': `Basic ${authHeader}`,
      },
      body: params.toString(),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Twitter token refresh failed: ${error}`);
    }

    const data = await response.json();
    return {
      access_token: data.access_token,
      expires_in: data.expires_in || 7200,
      refresh_token: data.refresh_token,
      token_type: data.token_type,
      scope: data.scope,
    };
  }

  async post(accessToken: string, profileId: string, content: PostContent): Promise<PostResult> {
    const tweetData: any = {
      text: content.text,
    };

    if (content.mediaUrls && content.mediaUrls.length > 0) {
      const mediaIds = await this.uploadMedia(accessToken, content.mediaUrls);
      if (mediaIds.length > 0) {
        tweetData.media = { media_ids: mediaIds };
      }
    }

    const response = await fetch('https://api.twitter.com/2/tweets', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(tweetData),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Twitter post failed: ${error}`);
    }

    const result = await response.json();

    return {
      id: result.data.id,
      url: `https://twitter.com/i/web/status/${result.data.id}`,
      platform: 'twitter',
    };
  }

  private async uploadMedia(accessToken: string, mediaUrls: string[]): Promise<string[]> {
    const mediaIds: string[] = [];

    for (const url of mediaUrls) {
      try {
        const mediaResponse = await fetch(url);
        const mediaBuffer = await mediaResponse.arrayBuffer();
        
        const uploadResponse = await fetch('https://upload.twitter.com/1.1/media/upload.json', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
          },
          body: new URLSearchParams({
            media_data: Buffer.from(mediaBuffer).toString('base64'),
          }),
        });

        if (uploadResponse.ok) {
          const uploadResult = await uploadResponse.json();
          mediaIds.push(uploadResult.media_id_string);
        }
      } catch (error) {
        console.error('Failed to upload media to Twitter:', error);
      }
    }

    return mediaIds;
  }
}
