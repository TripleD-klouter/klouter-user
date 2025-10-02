import { OAuthProvider, OAuthConfig } from './OAuthProvider';
import { LinkedInProvider } from './LinkedInProvider';
import { TwitterProvider } from './TwitterProvider';
import { FacebookProvider } from './FacebookProvider';

export type SupportedPlatform = 'linkedin' | 'twitter' | 'facebook' | 'instagram';

export class ProviderFactory {
  private static providers: Map<SupportedPlatform, OAuthProvider> = new Map();

  static getProvider(platform: SupportedPlatform): OAuthProvider {
    if (!this.providers.has(platform)) {
      const provider = this.createProvider(platform);
      this.providers.set(platform, provider);
    }

    return this.providers.get(platform)!;
  }

  private static createProvider(platform: SupportedPlatform): OAuthProvider {
    switch (platform) {
      case 'linkedin':
        return new LinkedInProvider();
      case 'twitter':
        return new TwitterProvider();
      case 'facebook':
      case 'instagram': {
        const config: OAuthConfig = {
          clientId: process.env.FACEBOOK_CLIENT_ID!,
          clientSecret: process.env.FACEBOOK_CLIENT_SECRET!,
          redirectUri: `${process.env.BASE_URL || 'http://localhost:5000'}/api/connectors/facebook/callback`,
          scopes: [
            'pages_show_list',
            'pages_read_engagement',
            'pages_manage_posts',
            'instagram_basic',
            'instagram_content_publish',
            'business_management'
          ],
          authUrl: 'https://www.facebook.com/v18.0/dialog/oauth',
          tokenUrl: 'https://graph.facebook.com/v18.0/oauth/access_token',
        };
        return new FacebookProvider(config);
      }
      default:
        throw new Error(`Unsupported platform: ${platform}`);
    }
  }

  static getSupportedPlatforms(): SupportedPlatform[] {
    return ['linkedin', 'twitter', 'facebook', 'instagram'];
  }

  static isPlatformSupported(platform: string): platform is SupportedPlatform {
    return this.getSupportedPlatforms().includes(platform as SupportedPlatform);
  }
}
