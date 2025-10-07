import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { 
  TrendingUp, 
  Sparkles, 
  Target, 
  Users,
  BarChart3,
  Lightbulb
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

interface InsightsData {
  insights: string[];
  benchmarks: {
    avgImpressions: number;
    avgEngagementRate: number;
    avgScore: number;
    topDecileScore: number;
  };
  patterns: {
    hasQuestion: { count: number; avgScore: number };
    hasNumbers: { count: number; avgScore: number };
    hasHashtags: { count: number; avgScore: number };
    hasCallToAction: { count: number; avgScore: number };
    hasEmoji: { count: number; avgScore: number };
  };
  sampleSize: number;
}

interface IndustryInsightsProps {
  industry?: string;
  platform?: string;
  className?: string;
}

export function IndustryInsights({ industry, platform, className }: IndustryInsightsProps) {
  const queryParams = new URLSearchParams();
  if (industry) queryParams.append('industry', industry);
  if (platform) queryParams.append('platform', platform);

  const { data, isLoading } = useQuery<InsightsData>({
    queryKey: ['/api/ai/learning/insights', { industry, platform }],
    queryFn: () => fetch(`/api/ai/learning/insights?${queryParams}`).then(res => res.json()),
  });

  const formatNumber = (num: number) => {
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toFixed(0);
  };

  const getPatternIcon = (pattern: string) => {
    switch (pattern) {
      case 'hasQuestion': return '❓';
      case 'hasNumbers': return '🔢';
      case 'hasHashtags': return '#️⃣';
      case 'hasCallToAction': return '👉';
      case 'hasEmoji': return '😊';
      default: return '•';
    }
  };

  const getPatternLabel = (pattern: string) => {
    switch (pattern) {
      case 'hasQuestion': return 'Questions';
      case 'hasNumbers': return 'Numbers/Stats';
      case 'hasHashtags': return 'Hashtags';
      case 'hasCallToAction': return 'Call to Action';
      case 'hasEmoji': return 'Emojis';
      default: return pattern;
    }
  };

  if (isLoading) {
    return (
      <Card className={className} data-testid="card-industry-insights-loading">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lightbulb className="h-5 w-5" />
            Industry Insights
          </CardTitle>
          <CardDescription>Loading insights...</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (!data || data.sampleSize === 0) {
    return (
      <Card className={className} data-testid="card-industry-insights-empty">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lightbulb className="h-5 w-5" />
            Industry Insights
          </CardTitle>
          <CardDescription>
            No shared data available yet
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Enable AI learning in your privacy settings to contribute to and benefit from industry insights.
          </p>
        </CardContent>
      </Card>
    );
  }

  const topPatterns = Object.entries(data.patterns)
    .filter(([_, value]) => value.count > 0)
    .sort((a, b) => b[1].avgScore - a[1].avgScore)
    .slice(0, 5);

  return (
    <Card className={className} data-testid="card-industry-insights">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lightbulb className="h-5 w-5" />
          Industry Insights
        </CardTitle>
        <CardDescription>
          Based on {formatNumber(data.sampleSize)} published posts
          {industry && ` in ${industry}`}
          {platform && ` on ${platform}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Key Insights */}
        {data.insights.length > 0 && (
          <div>
            <h4 className="font-medium mb-3 text-sm flex items-center gap-2">
              <TrendingUp className="h-4 w-4" />
              What's Working
            </h4>
            <div className="space-y-2">
              {data.insights.map((insight, idx) => (
                <div 
                  key={idx}
                  className="flex items-start gap-2 p-2 bg-muted/50 rounded-md"
                  data-testid={`insight-${idx}`}
                >
                  <Sparkles className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  <p className="text-sm">{insight}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Top Patterns */}
        {topPatterns.length > 0 && (
          <div>
            <h4 className="font-medium mb-3 text-sm flex items-center gap-2">
              <Target className="h-4 w-4" />
              Top Performing Patterns
            </h4>
            <div className="space-y-3">
              {topPatterns.map(([pattern, value]) => (
                <div key={pattern} className="space-y-1" data-testid={`pattern-${pattern}`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-lg">{getPatternIcon(pattern)}</span>
                      <span className="text-sm font-medium">{getPatternLabel(pattern)}</span>
                    </div>
                    <Badge variant="secondary" data-testid={`pattern-score-${pattern}`}>
                      {value.avgScore.toFixed(0)}
                    </Badge>
                  </div>
                  <Progress value={value.avgScore} className="h-1" />
                  <p className="text-xs text-muted-foreground">
                    {value.count} posts • Avg score: {value.avgScore.toFixed(1)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Benchmarks */}
        <div>
          <h4 className="font-medium mb-3 text-sm flex items-center gap-2">
            <BarChart3 className="h-4 w-4" />
            Industry Benchmarks
          </h4>
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 bg-muted/50 rounded-md" data-testid="benchmark-impressions">
              <div className="text-xs text-muted-foreground mb-1">Avg Impressions</div>
              <div className="text-lg font-bold">{formatNumber(data.benchmarks.avgImpressions)}</div>
            </div>
            <div className="p-3 bg-muted/50 rounded-md" data-testid="benchmark-engagement">
              <div className="text-xs text-muted-foreground mb-1">Avg Engagement</div>
              <div className="text-lg font-bold">{data.benchmarks.avgEngagementRate.toFixed(2)}%</div>
            </div>
            <div className="p-3 bg-muted/50 rounded-md" data-testid="benchmark-score">
              <div className="text-xs text-muted-foreground mb-1">Avg Score</div>
              <div className="text-lg font-bold">{data.benchmarks.avgScore.toFixed(0)}</div>
            </div>
            <div className="p-3 bg-muted/50 rounded-md" data-testid="benchmark-top">
              <div className="text-xs text-muted-foreground mb-1">Top 10% Score</div>
              <div className="text-lg font-bold">{data.benchmarks.topDecileScore.toFixed(0)}</div>
            </div>
          </div>
        </div>

        {/* Sample Size Note */}
        <div className="flex items-start gap-2 p-2 bg-blue-500/10 border border-blue-500/20 rounded-md">
          <Users className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
          <p className="text-xs text-muted-foreground">
            Insights are based on anonymized data from users who opted in to AI learning.
            Your data helps improve content recommendations for everyone.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
