import { db } from '../db';
import { posts, tenants } from '@shared/schema';
import { eq, and, sql, inArray } from 'drizzle-orm';

export interface CalendarSuggestion {
  dayOfWeek: number; // 0 = Sunday, 6 = Saturday
  timeOfDay: string; // "morning" (6-12), "afternoon" (12-17), "evening" (17-21), "night" (21-6)
  hour: number; // Recommended hour (0-23)
  platform: string;
  contentType: string;
  topics: string[];
  confidence: number; // 0-100 confidence score
  avgPerformanceScore: number;
  avgEngagementRate: number;
  sampleSize: number;
  recommendation: string;
}

export interface CalendarInsights {
  suggestions: CalendarSuggestion[];
  bestPostingDays: Array<{
    day: string;
    dayOfWeek: number;
    avgScore: number;
    postsCount: number;
  }>;
  bestPostingTimes: Array<{
    timeSlot: string;
    hour: number;
    avgScore: number;
    postsCount: number;
  }>;
  topPerformingContentTypes: Array<{
    contentType: string;
    avgScore: number;
    count: number;
  }>;
  platformRecommendations: Array<{
    platform: string;
    bestDay: string;
    bestTime: string;
    avgScore: number;
  }>;
}

const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TIME_SLOTS = {
  morning: { start: 6, end: 12, label: 'Morning (6am-12pm)' },
  afternoon: { start: 12, end: 17, label: 'Afternoon (12pm-5pm)' },
  evening: { start: 17, end: 21, label: 'Evening (5pm-9pm)' },
  night: { start: 21, end: 24, label: 'Night (9pm-12am)' }
};

function getTimeSlot(hour: number): string {
  if (hour >= 6 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

export async function generateCalendarSuggestions(tenantId: string): Promise<CalendarInsights> {
  // Get tenant's published posts with performance data
  const tenantPosts = await db
    .select()
    .from(posts)
    .where(and(
      eq(posts.tenantId, tenantId),
      eq(posts.status, 'published'),
      sql`${posts.performanceScore} IS NOT NULL`,
      sql`${posts.publishedAt} IS NOT NULL`
    ))
    .limit(500);

  // If not enough data, get cross-tenant data for benchmarking
  let benchmarkPosts: typeof tenantPosts = [];
  if (tenantPosts.length < 10) {
    const sharedTenants = await db
      .select()
      .from(tenants)
      .where(eq(tenants.shareDataForAILearning, true));
    
    const sharedTenantIds = sharedTenants.map(t => t.id);
    
    if (sharedTenantIds.length > 0) {
      benchmarkPosts = await db
        .select()
        .from(posts)
        .where(and(
          inArray(posts.tenantId, sharedTenantIds),
          eq(posts.status, 'published'),
          sql`${posts.performanceScore} IS NOT NULL`,
          sql`${posts.publishedAt} IS NOT NULL`
        ))
        .limit(1000);
    }
  }

  const allPosts = [...tenantPosts, ...benchmarkPosts];

  if (allPosts.length === 0) {
    return {
      suggestions: [],
      bestPostingDays: [],
      bestPostingTimes: [],
      topPerformingContentTypes: [],
      platformRecommendations: []
    };
  }

  // Analyze best posting days
  const dayAnalysis = new Map<number, { scores: number[], count: number }>();
  allPosts.forEach(post => {
    if (!post.publishedAt) return;
    const dayOfWeek = new Date(post.publishedAt).getDay();
    const score = parseFloat(post.performanceScore as string || '0');
    
    if (!dayAnalysis.has(dayOfWeek)) {
      dayAnalysis.set(dayOfWeek, { scores: [], count: 0 });
    }
    dayAnalysis.get(dayOfWeek)!.scores.push(score);
    dayAnalysis.get(dayOfWeek)!.count++;
  });

  const bestPostingDays = Array.from(dayAnalysis.entries())
    .map(([dayOfWeek, data]) => ({
      day: DAYS_OF_WEEK[dayOfWeek],
      dayOfWeek,
      avgScore: data.scores.reduce((a, b) => a + b, 0) / data.scores.length,
      postsCount: data.count
    }))
    .sort((a, b) => b.avgScore - a.avgScore);

  // Analyze best posting times
  const timeAnalysis = new Map<string, { scores: number[], count: number, hours: number[] }>();
  allPosts.forEach(post => {
    if (!post.publishedAt) return;
    const hour = new Date(post.publishedAt).getHours();
    const timeSlot = getTimeSlot(hour);
    const score = parseFloat(post.performanceScore as string || '0');
    
    if (!timeAnalysis.has(timeSlot)) {
      timeAnalysis.set(timeSlot, { scores: [], count: 0, hours: [] });
    }
    timeAnalysis.get(timeSlot)!.scores.push(score);
    timeAnalysis.get(timeSlot)!.count++;
    timeAnalysis.get(timeSlot)!.hours.push(hour);
  });

  const bestPostingTimes = Array.from(timeAnalysis.entries())
    .map(([timeSlot, data]) => ({
      timeSlot: TIME_SLOTS[timeSlot as keyof typeof TIME_SLOTS].label,
      hour: Math.round(data.hours.reduce((a, b) => a + b, 0) / data.hours.length),
      avgScore: data.scores.reduce((a, b) => a + b, 0) / data.scores.length,
      postsCount: data.count
    }))
    .sort((a, b) => b.avgScore - a.avgScore);

  // Analyze content types
  const contentTypeAnalysis = new Map<string, { scores: number[], count: number }>();
  allPosts.forEach(post => {
    if (!post.contentType) return;
    const score = parseFloat(post.performanceScore as string || '0');
    
    if (!contentTypeAnalysis.has(post.contentType)) {
      contentTypeAnalysis.set(post.contentType, { scores: [], count: 0 });
    }
    contentTypeAnalysis.get(post.contentType)!.scores.push(score);
    contentTypeAnalysis.get(post.contentType)!.count++;
  });

  const topPerformingContentTypes = Array.from(contentTypeAnalysis.entries())
    .map(([contentType, data]) => ({
      contentType,
      avgScore: data.scores.reduce((a, b) => a + b, 0) / data.scores.length,
      count: data.count
    }))
    .filter(ct => ct.count >= 3) // Only include if we have at least 3 samples
    .sort((a, b) => b.avgScore - a.avgScore)
    .slice(0, 5);

  // Platform-specific recommendations
  const platformAnalysis = new Map<string, Map<string, { dayOfWeek: number, hour: number, score: number }>>();
  allPosts.forEach(post => {
    if (!post.platform || !post.publishedAt) return;
    const platform = post.platform;
    const dayOfWeek = new Date(post.publishedAt).getDay();
    const hour = new Date(post.publishedAt).getHours();
    const timeSlot = getTimeSlot(hour);
    const score = parseFloat(post.performanceScore as string || '0');
    const key = `${dayOfWeek}-${timeSlot}`;
    
    if (!platformAnalysis.has(platform)) {
      platformAnalysis.set(platform, new Map());
    }
    
    const existing = platformAnalysis.get(platform)!.get(key);
    if (!existing || score > existing.score) {
      platformAnalysis.get(platform)!.set(key, { dayOfWeek, hour, score });
    }
  });

  const platformRecommendations = Array.from(platformAnalysis.entries())
    .map(([platform, timeData]) => {
      const bestSlot = Array.from(timeData.values())
        .sort((a, b) => b.score - a.score)[0];
      
      return {
        platform,
        bestDay: DAYS_OF_WEEK[bestSlot.dayOfWeek],
        bestTime: getTimeSlot(bestSlot.hour),
        avgScore: bestSlot.score
      };
    })
    .sort((a, b) => b.avgScore - a.avgScore);

  // Generate specific suggestions (combination of day, time, platform, content type)
  const suggestions: CalendarSuggestion[] = [];
  
  // Create suggestions based on combinations that performed well
  const suggestionMap = new Map<string, {
    dayOfWeek: number;
    hour: number;
    platform: string;
    contentType: string;
    topics: Set<string>;
    scores: number[];
    engagementRates: number[];
  }>();

  allPosts.forEach(post => {
    if (!post.publishedAt || !post.platform || !post.contentType) return;
    
    const dayOfWeek = new Date(post.publishedAt).getDay();
    const hour = new Date(post.publishedAt).getHours();
    const timeSlot = getTimeSlot(hour);
    const key = `${dayOfWeek}-${timeSlot}-${post.platform}-${post.contentType}`;
    
    if (!suggestionMap.has(key)) {
      suggestionMap.set(key, {
        dayOfWeek,
        hour,
        platform: post.platform,
        contentType: post.contentType,
        topics: new Set(),
        scores: [],
        engagementRates: []
      });
    }
    
    const suggestion = suggestionMap.get(key)!;
    suggestion.scores.push(parseFloat(post.performanceScore as string || '0'));
    suggestion.engagementRates.push(parseFloat(post.engagementRate as string || '0'));
    
    if (post.topicsExtracted) {
      post.topicsExtracted.forEach(topic => suggestion.topics.add(topic));
    }
  });

  // Convert to suggestions with confidence scores
  suggestionMap.forEach((data, key) => {
    if (data.scores.length < 2) return; // Need at least 2 samples
    
    const avgScore = data.scores.reduce((a, b) => a + b, 0) / data.scores.length;
    const avgEngagement = data.engagementRates.reduce((a, b) => a + b, 0) / data.engagementRates.length;
    
    // Calculate confidence based on sample size and consistency
    const variance = data.scores.reduce((sum, score) => sum + Math.pow(score - avgScore, 2), 0) / data.scores.length;
    const stdDev = Math.sqrt(variance);
    const consistency = Math.max(0, 100 - (stdDev * 2)); // Lower std dev = higher consistency
    const sampleConfidence = Math.min(100, (data.scores.length / 10) * 100); // More samples = higher confidence
    const confidence = (consistency * 0.6 + sampleConfidence * 0.4);
    
    if (avgScore >= 50 && confidence >= 30) { // Only suggest if decent performance and confidence
      const timeSlot = getTimeSlot(data.hour);
      const dayName = DAYS_OF_WEEK[data.dayOfWeek];
      const timeLabel = TIME_SLOTS[timeSlot as keyof typeof TIME_SLOTS].label.split('(')[0].trim();
      
      suggestions.push({
        dayOfWeek: data.dayOfWeek,
        timeOfDay: timeSlot,
        hour: data.hour,
        platform: data.platform,
        contentType: data.contentType,
        topics: Array.from(data.topics).slice(0, 5),
        confidence: Math.round(confidence),
        avgPerformanceScore: Math.round(avgScore * 10) / 10,
        avgEngagementRate: Math.round(avgEngagement * 10000) / 10000,
        sampleSize: data.scores.length,
        recommendation: `Post ${data.contentType} content on ${data.platform} on ${dayName} ${timeLabel} (around ${data.hour}:00)`
      });
    }
  });

  // Sort suggestions by performance and confidence
  suggestions.sort((a, b) => {
    const scoreA = a.avgPerformanceScore * (a.confidence / 100);
    const scoreB = b.avgPerformanceScore * (b.confidence / 100);
    return scoreB - scoreA;
  });

  return {
    suggestions: suggestions.slice(0, 20), // Top 20 suggestions
    bestPostingDays: bestPostingDays.slice(0, 7),
    bestPostingTimes: bestPostingTimes.slice(0, 4),
    topPerformingContentTypes,
    platformRecommendations
  };
}
