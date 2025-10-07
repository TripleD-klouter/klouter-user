import type { Post } from "@shared/schema";

/**
 * Anonymize post content by removing identifying information
 */
export function anonymizePostContent(content: string): string {
  let anonymized = content;

  // Remove @mentions
  anonymized = anonymized.replace(/@\w+/g, '@[user]');

  // Remove URLs that might contain identifying info
  anonymized = anonymized.replace(/https?:\/\/[^\s]+/g, '[url]');

  // Remove email addresses
  anonymized = anonymized.replace(/[\w.-]+@[\w.-]+\.\w+/g, '[email]');

  // Remove phone numbers (basic patterns)
  anonymized = anonymized.replace(/\+?\d{1,4}?[-.\s]?\(?\d{1,3}?\)?[-.\s]?\d{1,4}[-.\s]?\d{1,4}[-.\s]?\d{1,9}/g, '[phone]');

  return anonymized;
}

/**
 * Anonymize post data for cross-tenant learning
 * Removes all identifying information while preserving performance metrics
 */
export interface AnonymizedPost {
  content: string;
  performanceScore: number | null;
  engagementRate: number | null;
  topics: string[];
  platform: string | null;
  industry: string | null;
  contentType: string | null;
  engagement: {
    impressions?: number;
    reach?: number;
    likes?: number;
    comments?: number;
    shares?: number;
    clicks?: number;
    saves?: number;
  };
  publishedAt: Date | null;
}

export function anonymizePost(post: Post): AnonymizedPost | null {
  // Don't anonymize posts without performance data
  if (!post.performanceScore || !post.engagement) {
    return null;
  }

  const engagement = post.engagement as any;

  return {
    content: anonymizePostContent(post.content),
    performanceScore: post.performanceScore ? parseFloat(post.performanceScore as string) : null,
    engagementRate: post.engagementRate ? parseFloat(post.engagementRate as string) : null,
    topics: post.topicsExtracted || [],
    platform: post.platform,
    industry: post.industryTag,
    contentType: post.contentType,
    engagement: {
      impressions: engagement.impressions,
      reach: engagement.reach,
      likes: engagement.engagement?.likes,
      comments: engagement.engagement?.comments,
      shares: engagement.engagement?.shares,
      clicks: engagement.engagement?.clicks,
      saves: engagement.engagement?.saves,
    },
    publishedAt: post.publishedAt,
  };
}

/**
 * Anonymize multiple posts for learning
 */
export function anonymizePosts(posts: Post[]): AnonymizedPost[] {
  return posts
    .map(post => anonymizePost(post))
    .filter((post): post is AnonymizedPost => post !== null);
}

/**
 * Calculate content patterns from posts
 */
export function extractContentPatterns(posts: Post[]): {
  hasQuestion: { count: number; avgScore: number };
  hasNumbers: { count: number; avgScore: number };
  hasHashtags: { count: number; avgScore: number };
  avgLength: number;
  optimalLength?: { min: number; max: number; avgScore: number };
} {
  let hasQuestionCount = 0;
  let hasQuestionTotalScore = 0;
  let hasNumbersCount = 0;
  let hasNumbersTotalScore = 0;
  let hasHashtagsCount = 0;
  let hasHashtagsTotalScore = 0;
  let totalLength = 0;
  let validPosts = 0;

  const lengthBuckets: { [key: string]: { count: number; totalScore: number } } = {};

  posts.forEach(post => {
    const score = post.performanceScore ? parseFloat(post.performanceScore as string) : 0;
    if (score === 0) return;

    validPosts++;
    totalLength += post.content.length;

    // Question pattern
    if (post.content.includes('?')) {
      hasQuestionCount++;
      hasQuestionTotalScore += score;
    }

    // Numbers pattern
    if (/\d+/.test(post.content)) {
      hasNumbersCount++;
      hasNumbersTotalScore += score;
    }

    // Hashtags pattern
    if (/#\w+/.test(post.content)) {
      hasHashtagsCount++;
      hasHashtagsTotalScore += score;
    }

    // Length buckets
    const lengthBucket = Math.floor(post.content.length / 50) * 50; // 0-50, 50-100, etc.
    if (!lengthBuckets[lengthBucket]) {
      lengthBuckets[lengthBucket] = { count: 0, totalScore: 0 };
    }
    lengthBuckets[lengthBucket].count++;
    lengthBuckets[lengthBucket].totalScore += score;
  });

  // Find optimal length range
  let optimalLength;
  let bestAvgScore = 0;
  for (const [bucket, data] of Object.entries(lengthBuckets)) {
    const avgScore = data.totalScore / data.count;
    if (avgScore > bestAvgScore && data.count >= 3) { // Need at least 3 posts
      bestAvgScore = avgScore;
      const min = parseInt(bucket);
      optimalLength = { min, max: min + 50, avgScore };
    }
  }

  return {
    hasQuestion: {
      count: hasQuestionCount,
      avgScore: hasQuestionCount > 0 ? hasQuestionTotalScore / hasQuestionCount : 0,
    },
    hasNumbers: {
      count: hasNumbersCount,
      avgScore: hasNumbersCount > 0 ? hasNumbersTotalScore / hasNumbersCount : 0,
    },
    hasHashtags: {
      count: hasHashtagsCount,
      avgScore: hasHashtagsCount > 0 ? hasHashtagsTotalScore / hasHashtagsCount : 0,
    },
    avgLength: validPosts > 0 ? Math.round(totalLength / validPosts) : 0,
    optimalLength,
  };
}
