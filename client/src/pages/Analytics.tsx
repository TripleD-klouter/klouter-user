import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BarChart3, TrendingUp, Eye, Heart, MessageCircle, Share, Loader2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";

interface AnalyticsOverview {
  totalReach: number;
  totalEngagement: number;
  totalComments: number;
  totalShares: number;
  totalPublishedPosts: number;
}

interface TopPost {
  id: string;
  content: string;
  platforms: string[];
  publishedAt: string;
  engagement: {
    likes?: number;
    comments?: number;
    shares?: number;
    views?: number;
    reactions?: number;
    reposts?: number;
  };
  engagementScore: number;
}

interface PlatformStat {
  platform: string;
  postsCount: number;
  totalEngagement: number;
  averageEngagement: number;
}

const getPlatformColor = (platform: string) => {
  switch (platform.toLowerCase()) {
    case 'linkedin': return 'bg-blue-600';
    case 'twitter': return 'bg-gray-800 dark:bg-gray-200';
    case 'instagram': return 'bg-pink-600';
    case 'facebook': return 'bg-blue-700';
    default: return 'bg-gray-500';
  }
};

const formatNumber = (num: number) => {
  if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
  return num.toString();
};

export default function Analytics() {
  // Fetch analytics overview
  const { data: overview, isLoading: overviewLoading } = useQuery<AnalyticsOverview>({
    queryKey: ["/api/analytics/overview"],
  });

  // Fetch top performing posts
  const { data: topPostsData, isLoading: topPostsLoading } = useQuery<{ topPosts: TopPost[] }>({
    queryKey: ["/api/analytics/top-posts"],
  });

  // Fetch platform performance
  const { data: platformData, isLoading: platformLoading } = useQuery<{ platformStats: PlatformStat[] }>({
    queryKey: ["/api/analytics/platform-performance"],
  });

  const isLoading = overviewLoading || topPostsLoading || platformLoading;
  const topPosts = topPostsData?.topPosts || [];
  const platformStats = platformData?.platformStats || [];

  return (
    <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
      <div className="flex items-center justify-between space-y-2">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Analytics</h2>
          <p className="text-muted-foreground">
            Track your social media performance and engagement
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Button variant="outline" data-testid="button-export-analytics">
            Export Report
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Reach</CardTitle>
            <Eye className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {overviewLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : formatNumber(overview?.totalReach || 0)}
            </div>
            <p className="text-xs text-muted-foreground">
              {overview?.totalPublishedPosts || 0} published posts
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Engagement</CardTitle>
            <Heart className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {overviewLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : formatNumber(overview?.totalEngagement || 0)}
            </div>
            <p className="text-xs text-muted-foreground">
              Likes, reactions & interactions
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Comments</CardTitle>
            <MessageCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {overviewLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : formatNumber(overview?.totalComments || 0)}
            </div>
            <p className="text-xs text-muted-foreground">
              Total comments received
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Shares</CardTitle>
            <Share className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {overviewLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : formatNumber(overview?.totalShares || 0)}
            </div>
            <p className="text-xs text-muted-foreground">
              Shares & reposts
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-7">
        <Card className="col-span-4">
          <CardHeader>
            <CardTitle>Performance Overview</CardTitle>
            <CardDescription>
              Your account's engagement metrics overview
            </CardDescription>
          </CardHeader>
          <CardContent className="h-[300px]">
            {overviewLoading ? (
              <div className="h-full flex items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin" />
              </div>
            ) : (overview?.totalPublishedPosts || 0) === 0 ? (
              <div className="h-full flex items-center justify-center">
                <div className="text-center text-muted-foreground">
                  <BarChart3 className="mx-auto h-12 w-12 mb-4" />
                  <h3 className="text-lg font-medium mb-2">No Analytics Data</h3>
                  <p className="text-sm">Start posting content to see analytics and insights.</p>
                </div>
              </div>
            ) : (
              <div className="h-full p-4">
                <div className="grid grid-cols-2 gap-4 h-full">
                  <div className="space-y-4">
                    <div className="text-center">
                      <div className="text-3xl font-bold text-blue-600">{formatNumber(overview?.totalReach || 0)}</div>
                      <div className="text-sm text-muted-foreground">Total Reach</div>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold text-green-600">{formatNumber(overview?.totalEngagement || 0)}</div>
                      <div className="text-sm text-muted-foreground">Total Engagement</div>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <div className="text-center">
                      <div className="text-2xl font-bold text-purple-600">{formatNumber(overview?.totalComments || 0)}</div>
                      <div className="text-sm text-muted-foreground">Comments</div>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold text-orange-600">{formatNumber(overview?.totalShares || 0)}</div>
                      <div className="text-sm text-muted-foreground">Shares</div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="col-span-3">
          <CardHeader>
            <CardTitle>Top Performing Posts</CardTitle>
            <CardDescription>
              Your best performing content
            </CardDescription>
          </CardHeader>
          <CardContent className="h-[300px]">
            {topPostsLoading ? (
              <div className="h-full flex items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin" />
              </div>
            ) : topPosts.length === 0 ? (
              <div className="h-full flex items-center justify-center">
                <div className="text-center text-muted-foreground">
                  <TrendingUp className="mx-auto h-8 w-8 mb-4" />
                  <h3 className="text-lg font-medium mb-2">No Posts Yet</h3>
                  <p className="text-sm">Create posts to see performance data.</p>
                </div>
              </div>
            ) : (
              <div className="space-y-3 max-h-full overflow-y-auto">
                {topPosts.map((post) => (
                  <div key={post.id} className="border rounded-lg p-3 space-y-2" data-testid={`top-post-${post.id}`}>
                    <div className="flex items-center justify-between">
                      <div className="flex space-x-1">
                        {post.platforms.map((platform) => (
                          <Badge key={platform} variant="outline" className="text-xs">
                            {platform}
                          </Badge>
                        ))}
                      </div>
                      <Badge variant="secondary" className="text-xs">
                        {post.engagementScore} engagements
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground line-clamp-2">{post.content}</p>
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>
                        {post.engagement.likes || 0} likes, {post.engagement.comments || 0} comments
                      </span>
                      <span>
                        {post.publishedAt ? format(parseISO(post.publishedAt), 'MMM dd') : 'N/A'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Platform Performance</CardTitle>
            <CardDescription>Engagement by social platform</CardDescription>
          </CardHeader>
          <CardContent>
            {platformLoading ? (
              <div className="h-[200px] flex items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
            ) : (
              <div className="space-y-4">
                {platformStats.map((stat) => (
                  <div key={stat.platform} className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <div className={`w-3 h-3 rounded ${getPlatformColor(stat.platform)}`}></div>
                      <span className="text-sm capitalize">{stat.platform === 'twitter' ? 'X (Twitter)' : stat.platform}</span>
                    </div>
                    <div className="text-right">
                      <Badge variant="outline">{stat.postsCount} posts</Badge>
                      {stat.totalEngagement > 0 && (
                        <div className="text-xs text-muted-foreground mt-1">
                          {formatNumber(stat.averageEngagement)} avg. engagement
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Best Posting Times</CardTitle>
            <CardDescription>Optimal times for engagement</CardDescription>
          </CardHeader>
          <CardContent className="h-[200px] flex items-center justify-center">
            <div className="text-center text-muted-foreground">
              <p className="text-sm">Feature coming soon...</p>
              <p className="text-xs">Analyzing posting patterns</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Audience Growth</CardTitle>
            <CardDescription>Follower growth across platforms</CardDescription>
          </CardHeader>
          <CardContent className="h-[200px] flex items-center justify-center">
            <div className="text-center text-muted-foreground">
              <p className="text-sm">Feature coming soon...</p>
              <p className="text-xs">Connect accounts to see growth data</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}