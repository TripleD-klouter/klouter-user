import type { Post } from "@shared/schema";

// Platform-specific weights for performance calculation
const PLATFORM_WEIGHTS = {
  linkedin: {
    engagementRate: 0.40,
    reachEfficiency: 0.25,
    platformSpecific: 0.20,
    recencyBoost: 0.15,
  },
  twitter: {
    engagementRate: 0.45,
    reachEfficiency: 0.20,
    platformSpecific: 0.20,
    recencyBoost: 0.15,
  },
  facebook: {
    engagementRate: 0.40,
    reachEfficiency: 0.25,
    platformSpecific: 0.20,
    recencyBoost: 0.15,
  },
  instagram: {
    engagementRate: 0.35,
    reachEfficiency: 0.25,
    platformSpecific: 0.25,
    recencyBoost: 0.15,
  },
};

// Industry benchmarks for engagement rates (these should ideally come from database)
const INDUSTRY_BENCHMARKS = {
  technology: { avgEngagementRate: 0.04, avgReach: 0.15 },
  healthcare: { avgEngagementRate: 0.035, avgReach: 0.12 },
  finance: { avgEngagementRate: 0.038, avgReach: 0.14 },
  retail: { avgEngagementRate: 0.045, avgReach: 0.18 },
  education: { avgEngagementRate: 0.042, avgReach: 0.16 },
  default: { avgEngagementRate: 0.04, avgReach: 0.15 },
};

interface EngagementData {
  impressions?: number;
  reach?: number;
  engagement?: {
    likes?: number;
    comments?: number;
    shares?: number;
    clicks?: number;
    saves?: number;
  };
  video?: {
    views?: number;
    watchTime?: number;
  };
}

/**
 * Calculate engagement rate: (likes + comments + shares) / impressions
 */
function calculateEngagementRate(engagement: EngagementData): number {
  if (!engagement.impressions || engagement.impressions === 0) {
    return 0;
  }

  const totalEngagement = 
    (engagement.engagement?.likes || 0) +
    (engagement.engagement?.comments || 0) +
    (engagement.engagement?.shares || 0);

  return totalEngagement / engagement.impressions;
}

/**
 * Calculate reach efficiency: reach / impressions
 */
function calculateReachEfficiency(engagement: EngagementData): number {
  if (!engagement.impressions || engagement.impressions === 0) {
    return 0;
  }

  return (engagement.reach || 0) / engagement.impressions;
}

/**
 * Calculate platform-specific score based on unique metrics
 */
function calculatePlatformSpecificScore(
  platform: string,
  engagement: EngagementData
): number {
  const impressions = engagement.impressions || 1;

  switch (platform?.toLowerCase()) {
    case 'linkedin':
      // LinkedIn: Focus on profile clicks and professional engagement
      return ((engagement.engagement?.clicks || 0) / impressions) * 100;
    
    case 'twitter':
      // Twitter: Focus on retweets and profile visits
      return ((engagement.engagement?.shares || 0) / impressions) * 100;
    
    case 'facebook':
      // Facebook: Focus on shares and reactions diversity
      return ((engagement.engagement?.shares || 0) / impressions) * 100;
    
    case 'instagram':
      // Instagram: Focus on saves and video views
      const saves = (engagement.engagement?.saves || 0) / impressions;
      const videoViews = (engagement.video?.views || 0) / impressions;
      return (saves + videoViews) * 50; // Scale to 0-100
    
    default:
      return 0;
  }
}

/**
 * Calculate recency boost - newer posts get higher scores
 */
function calculateRecencyBoost(publishedAt: Date | null): number {
  if (!publishedAt) return 0;

  const now = new Date();
  const ageInDays = (now.getTime() - new Date(publishedAt).getTime()) / (1000 * 60 * 60 * 24);

  // Exponential decay: 100% for 0 days old, 50% for 30 days, 25% for 60 days
  return Math.max(0, 100 * Math.exp(-ageInDays / 43.2)); // ln(2) * 30 ≈ 43.2
}

/**
 * Calculate overall performance score (0-100)
 */
export function calculatePerformanceScore(
  post: Post,
  industryBenchmark?: { avgEngagementRate: number; avgReach: number }
): number {
  if (!post.engagement || !post.platform) {
    return 0;
  }

  const engagement = post.engagement as EngagementData;
  const platform = post.platform.toLowerCase();
  const weights = PLATFORM_WEIGHTS[platform as keyof typeof PLATFORM_WEIGHTS] || PLATFORM_WEIGHTS.linkedin;

  // Get benchmark or use default
  const benchmark = industryBenchmark || INDUSTRY_BENCHMARKS.default;

  // Calculate individual scores
  const engagementRate = calculateEngagementRate(engagement);
  const reachEfficiency = calculateReachEfficiency(engagement);
  const platformScore = calculatePlatformSpecificScore(platform, engagement);
  const recencyBoost = calculateRecencyBoost(post.publishedAt);

  // Normalize scores against benchmarks (0-100 scale)
  const engagementScore = Math.min(100, (engagementRate / benchmark.avgEngagementRate) * 50);
  const reachScore = Math.min(100, (reachEfficiency / benchmark.avgReach) * 50);

  // Weighted average
  const finalScore =
    engagementScore * weights.engagementRate +
    reachScore * weights.reachEfficiency +
    platformScore * weights.platformSpecific +
    recencyBoost * weights.recencyBoost;

  return Math.min(100, Math.max(0, finalScore));
}

/**
 * Extract topics from post content
 */
export function extractTopics(content: string): string[] {
  const topics: string[] = [];

  // Extract hashtags
  const hashtagRegex = /#(\w+)/g;
  const hashtags = content.match(hashtagRegex);
  if (hashtags) {
    topics.push(...hashtags.map(tag => tag.toLowerCase()));
  }

  // Extract common keywords (simple approach - can be enhanced with NLP)
  const keywords = [
    'ai', 'artificial intelligence', 'machine learning', 'automation',
    'productivity', 'tips', 'strategy', 'growth', 'marketing',
    'sales', 'leadership', 'innovation', 'technology', 'startup'
  ];

  const lowerContent = content.toLowerCase();
  keywords.forEach(keyword => {
    if (lowerContent.includes(keyword)) {
      topics.push(keyword);
    }
  });

  // Remove duplicates
  return Array.from(new Set(topics));
}

/**
 * Determine content type based on content analysis
 */
export function determineContentType(content: string): string {
  const lowerContent = content.toLowerCase();

  // Question
  if (content.includes('?')) {
    return 'question';
  }

  // How-to / Tutorial
  if (lowerContent.includes('how to') || lowerContent.includes('step') || lowerContent.includes('guide')) {
    return 'how-to';
  }

  // Tips / Advice
  if (lowerContent.includes('tip') || lowerContent.includes('advice') || lowerContent.match(/\d+\s+(ways|tips|reasons)/)) {
    return 'tip';
  }

  // Announcement
  if (lowerContent.includes('announce') || lowerContent.includes('launch') || lowerContent.includes('excited to share')) {
    return 'announcement';
  }

  // Story / Personal
  if (lowerContent.includes('my') || lowerContent.includes('i ') || lowerContent.includes('story')) {
    return 'story';
  }

  // Opinion / Thought leadership
  if (lowerContent.includes('believe') || lowerContent.includes('think') || lowerContent.includes('opinion')) {
    return 'opinion';
  }

  // List / Listicle
  if (lowerContent.match(/^\d+\./) || lowerContent.match(/\d+\s+(things|ways|reasons|tips)/)) {
    return 'list';
  }

  // Default
  return 'general';
}

/**
 * Get industry-specific benchmark
 */
export function getIndustryBenchmark(industry: string | null | undefined): {
  avgEngagementRate: number;
  avgReach: number;
} {
  if (!industry) {
    return INDUSTRY_BENCHMARKS.default;
  }

  const industryKey = industry.toLowerCase();
  return INDUSTRY_BENCHMARKS[industryKey as keyof typeof INDUSTRY_BENCHMARKS] || INDUSTRY_BENCHMARKS.default;
}
