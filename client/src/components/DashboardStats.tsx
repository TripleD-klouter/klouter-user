import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { 
  Users, 
  Calendar, 
  BarChart3, 
  TrendingUp, 
  MessageSquare, 
  Heart,
  Repeat2,
  Eye
} from "lucide-react";

interface DashboardStatsProps {
  stats: {
    totalAccounts: number;
    scheduledPosts: number;
    totalEngagement: number;
    monthlyGrowth: number;
    recentPosts: {
      platform: "linkedin" | "twitter" | "instagram" | "facebook";
      content: string;
      scheduledFor: string;
      status: "scheduled" | "published" | "failed";
      engagement?: {
        likes: number;
        shares: number;
        comments: number;
        views: number;
      };
    }[];
    platformStats: {
      platform: "linkedin" | "twitter" | "instagram" | "facebook";
      followers: number;
      engagement: number;
      posts: number;
    }[];
  };
}

const platformColors = {
  linkedin: "text-blue-600",
  twitter: "text-gray-800 dark:text-gray-200",
  instagram: "text-pink-600",
  facebook: "text-blue-700",
};

const statusColors = {
  scheduled: "bg-yellow-500",
  published: "bg-green-500",
  failed: "bg-red-500",
};

export function DashboardStats({ stats }: DashboardStatsProps) {
  const formatNumber = (num: number) => {
    if (num >= 1000000) {
      return (num / 1000000).toFixed(1) + "M";
    } else if (num >= 1000) {
      return (num / 1000).toFixed(1) + "K";
    }
    return num.toString();
  };

  return (
    <div className="space-y-6">
      {/* Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card data-testid="card-stat-accounts">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Connected Accounts</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-total-accounts">
              {stats.totalAccounts}
            </div>
            <p className="text-xs text-muted-foreground">
              Across all platforms
            </p>
          </CardContent>
        </Card>

        <Card data-testid="card-stat-scheduled">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Scheduled Posts</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-scheduled-posts">
              {stats.scheduledPosts}
            </div>
            <p className="text-xs text-muted-foreground">
              Next 30 days
            </p>
          </CardContent>
        </Card>

        <Card data-testid="card-stat-engagement">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Engagement</CardTitle>
            <BarChart3 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-total-engagement">
              {formatNumber(stats.totalEngagement)}
            </div>
            <p className="text-xs text-muted-foreground">
              This month
            </p>
          </CardContent>
        </Card>

        <Card data-testid="card-stat-growth">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Monthly Growth</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-monthly-growth">
              +{stats.monthlyGrowth}%
            </div>
            <p className="text-xs text-muted-foreground">
              From last month
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Platform Stats */}
      <Card data-testid="card-platform-stats">
        <CardHeader>
          <CardTitle>Platform Performance</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {stats.platformStats.map((platform) => (
              <div key={platform.platform} className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div 
                      className={`w-3 h-3 rounded-full ${platformColors[platform.platform]}`}
                      style={{ backgroundColor: 'currentColor' }}
                    />
                    <span className="font-medium capitalize">
                      {platform.platform}
                    </span>
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {formatNumber(platform.followers)} followers
                  </div>
                </div>
                <Progress 
                  value={platform.engagement} 
                  className="h-2"
                  data-testid={`progress-engagement-${platform.platform}`}
                />
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>{platform.posts} posts</span>
                  <span>{platform.engagement}% engagement</span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Recent Posts */}
      <Card data-testid="card-recent-posts">
        <CardHeader>
          <CardTitle>Recent Posts</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {stats.recentPosts.map((post, index) => (
              <div 
                key={index} 
                className="flex items-start justify-between p-3 rounded-lg border"
                data-testid={`post-${index}`}
              >
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-2">
                    <div 
                      className={`w-2 h-2 rounded-full ${statusColors[post.status]}`}
                    />
                    <span className="text-sm font-medium capitalize">
                      {post.platform}
                    </span>
                    <Badge variant="outline" className="text-xs">
                      {post.status}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground mb-2 line-clamp-2">
                    {post.content}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {post.scheduledFor}
                  </p>
                </div>
                
                {post.engagement && post.status === "published" && (
                  <div className="flex gap-4 text-xs text-muted-foreground ml-4">
                    <div className="flex items-center gap-1">
                      <Heart className="h-3 w-3" />
                      {formatNumber(post.engagement.likes)}
                    </div>
                    <div className="flex items-center gap-1">
                      <Repeat2 className="h-3 w-3" />
                      {formatNumber(post.engagement.shares)}
                    </div>
                    <div className="flex items-center gap-1">
                      <MessageSquare className="h-3 w-3" />
                      {formatNumber(post.engagement.comments)}
                    </div>
                    <div className="flex items-center gap-1">
                      <Eye className="h-3 w-3" />
                      {formatNumber(post.engagement.views)}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}