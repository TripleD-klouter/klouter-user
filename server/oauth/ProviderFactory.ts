import { OAuthProvider } from './OAuthProvider';
import { LinkedInProvider } from './LinkedInProvider';
import { TwitterProvider } from './TwitterProvider';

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
        throw new Error('Facebook provider not yet implemented');
      case 'instagram':
        throw new Error('Instagram provider not yet implemented');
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
