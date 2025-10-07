import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Progress } from "@/components/ui/progress";
import { 
  Calendar, 
  TrendingUp, 
  Users, 
  Eye, 
  Heart, 
  MessageCircle, 
  Share2,
  Target,
  Sparkles,
  Copy
} from "lucide-react";
import { format } from "date-fns";
import type { Post } from "@shared/schema";

interface PostDetailModalProps {
  post: Post | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReusePattern?: (post: Post) => void;
}

export function PostDetailModal({ post, open, onOpenChange, onReusePattern }: PostDetailModalProps) {
  if (!post) return null;

  const performanceScore = parseFloat(post.performanceScore as string || '0');
  const engagementRate = parseFloat(post.engagementRate as string || '0');
  const engagement = post.engagement as any;
  
  const getScoreColor = (score: number) => {
    if (score >= 80) return "text-green-500";
    if (score >= 60) return "text-blue-500";
    if (score >= 40) return "text-yellow-500";
    return "text-red-500";
  };

  const getScoreLabel = (score: number) => {
    if (score >= 80) return "Excellent";
    if (score >= 60) return "Good";
    if (score >= 40) return "Fair";
    return "Needs Improvement";
  };

  const formatNumber = (num: number | undefined) => {
    if (!num) return '0';
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toString();
  };

  const topics = post.topicsExtracted || [];
  const hasAnalytics = engagement && (engagement.impressions || engagement.likes || engagement.comments);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto" data-testid="modal-post-detail">
        <DialogHeader>
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1">
              <DialogTitle className="text-xl" data-testid="text-post-title">Post Performance Analysis</DialogTitle>
              <DialogDescription className="mt-1">
                Published {post.publishedAt ? format(new Date(post.publishedAt), 'MMM d, yyyy') : 'Not yet published'}
              </DialogDescription>
            </div>
            <Badge variant={post.contentRequestId ? 'default' : 'secondary'} data-testid="badge-post-source">
              {post.contentRequestId ? <Sparkles className="w-3 h-3 mr-1" /> : null}
              {post.contentRequestId ? 'AI Generated' : 'Manual'}
            </Badge>
          </div>
        </DialogHeader>

        <div className="space-y-6">
          {/* Post Content */}
          <div>
            <h4 className="font-medium mb-2 text-sm text-muted-foreground">Content</h4>
            <p className="text-sm leading-relaxed bg-muted/50 p-4 rounded-md" data-testid="text-post-content">
              {post.content}
            </p>
          </div>

          {/* Platform & Status */}
          <div className="flex gap-4">
            <div className="flex-1">
              <h4 className="font-medium mb-2 text-sm text-muted-foreground">Platform</h4>
              <Badge variant="outline" data-testid="badge-platform">
                {post.platform ? post.platform.charAt(0).toUpperCase() + post.platform.slice(1) : 'N/A'}
              </Badge>
            </div>
            <div className="flex-1">
              <h4 className="font-medium mb-2 text-sm text-muted-foreground">Status</h4>
              <Badge 
                variant={post.status === 'published' ? 'default' : post.status === 'scheduled' ? 'secondary' : 'outline'}
                data-testid="badge-status"
              >
                {post.status.charAt(0).toUpperCase() + post.status.slice(1)}
              </Badge>
            </div>
            {post.contentType && (
              <div className="flex-1">
                <h4 className="font-medium mb-2 text-sm text-muted-foreground">Content Type</h4>
                <Badge variant="outline" data-testid="badge-content-type">
                  {post.contentType}
                </Badge>
              </div>
            )}
          </div>

          {/* Topics */}
          {topics.length > 0 && (
            <div>
              <h4 className="font-medium mb-2 text-sm text-muted-foreground">Topics</h4>
              <div className="flex flex-wrap gap-2">
                {topics.map((topic: string, idx: number) => (
                  <Badge key={idx} variant="secondary" data-testid={`badge-topic-${idx}`}>
                    {topic}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          <Separator />

          {/* Performance Score */}
          {performanceScore > 0 && (
            <>
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="font-medium text-sm text-muted-foreground">Performance Score</h4>
                  <div className="text-right">
                    <div className={`text-3xl font-bold ${getScoreColor(performanceScore)}`} data-testid="text-performance-score">
                      {performanceScore.toFixed(1)}
                    </div>
                    <div className="text-xs text-muted-foreground">{getScoreLabel(performanceScore)}</div>
                  </div>
                </div>
                <Progress value={performanceScore} className="h-2" data-testid="progress-performance" />
                <p className="text-xs text-muted-foreground mt-2">
                  Based on engagement rate (40%), reach efficiency (25%), platform metrics (20%), and recency (15%)
                </p>
              </div>

              <Separator />
            </>
          )}

          {/* Engagement Metrics */}
          {hasAnalytics && (
            <>
              <div>
                <h4 className="font-medium mb-4 text-sm text-muted-foreground">Engagement Metrics</h4>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {engagement.impressions !== undefined && (
                    <div className="space-y-1" data-testid="metric-impressions">
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Eye className="w-4 h-4" />
                        <span className="text-xs">Impressions</span>
                      </div>
                      <div className="text-2xl font-bold">{formatNumber(engagement.impressions)}</div>
                    </div>
                  )}
                  {engagement.likes !== undefined && (
                    <div className="space-y-1" data-testid="metric-likes">
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Heart className="w-4 h-4" />
                        <span className="text-xs">Likes</span>
                      </div>
                      <div className="text-2xl font-bold">{formatNumber(engagement.likes)}</div>
                    </div>
                  )}
                  {engagement.comments !== undefined && (
                    <div className="space-y-1" data-testid="metric-comments">
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <MessageCircle className="w-4 h-4" />
                        <span className="text-xs">Comments</span>
                      </div>
                      <div className="text-2xl font-bold">{formatNumber(engagement.comments)}</div>
                    </div>
                  )}
                  {engagement.shares !== undefined && (
                    <div className="space-y-1" data-testid="metric-shares">
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Share2 className="w-4 h-4" />
                        <span className="text-xs">Shares</span>
                      </div>
                      <div className="text-2xl font-bold">{formatNumber(engagement.shares)}</div>
                    </div>
                  )}
                </div>
                {engagementRate > 0 && (
                  <div className="mt-4 p-3 bg-muted/50 rounded-md">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Engagement Rate</span>
                      <span className="text-lg font-bold" data-testid="text-engagement-rate">
                        {engagementRate.toFixed(2)}%
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <Separator />
            </>
          )}

          {/* Insights */}
          {performanceScore > 0 && (
            <div>
              <h4 className="font-medium mb-3 text-sm text-muted-foreground">Performance Insights</h4>
              <div className="space-y-2">
                {performanceScore >= 80 && (
                  <div className="flex items-start gap-2 p-3 bg-green-500/10 border border-green-500/20 rounded-md" data-testid="insight-excellent">
                    <TrendingUp className="w-4 h-4 text-green-500 mt-0.5" />
                    <div className="flex-1">
                      <p className="text-sm">
                        <strong>Top Performer!</strong> This post significantly outperformed your average. 
                        Consider reusing this content pattern and style.
                      </p>
                    </div>
                  </div>
                )}
                {performanceScore >= 60 && performanceScore < 80 && (
                  <div className="flex items-start gap-2 p-3 bg-blue-500/10 border border-blue-500/20 rounded-md" data-testid="insight-good">
                    <Target className="w-4 h-4 text-blue-500 mt-0.5" />
                    <div className="flex-1">
                      <p className="text-sm">
                        <strong>Good Performance!</strong> This post performed well and resonated with your audience. 
                        Similar content could yield even better results.
                      </p>
                    </div>
                  </div>
                )}
                {performanceScore < 40 && (
                  <div className="flex items-start gap-2 p-3 bg-yellow-500/10 border border-yellow-500/20 rounded-md" data-testid="insight-improvement">
                    <Users className="w-4 h-4 text-yellow-500 mt-0.5" />
                    <div className="flex-1">
                      <p className="text-sm">
                        <strong>Room for Improvement.</strong> Consider trying different topics, formats, or posting times. 
                        Analyze your top performers for inspiration.
                      </p>
                    </div>
                  </div>
                )}
                {topics.some((t: string) => t.startsWith('#')) && (
                  <div className="flex items-start gap-2 p-3 bg-muted/50 border rounded-md" data-testid="insight-hashtags">
                    <Sparkles className="w-4 h-4 text-muted-foreground mt-0.5" />
                    <div className="flex-1">
                      <p className="text-sm text-muted-foreground">
                        Using hashtags can help increase discoverability. This post includes {topics.filter((t: string) => t.startsWith('#')).length} hashtag(s).
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex gap-3 pt-2">
            {onReusePattern && post.status === 'published' && performanceScore >= 60 && (
              <Button 
                onClick={() => onReusePattern(post)} 
                variant="default"
                className="flex-1"
                data-testid="button-reuse-pattern"
              >
                <Sparkles className="w-4 h-4 mr-2" />
                Reuse This Pattern
              </Button>
            )}
            <Button 
              onClick={() => navigator.clipboard.writeText(post.content)}
              variant="outline"
              className="flex-1"
              data-testid="button-copy-content"
            >
              <Copy className="w-4 h-4 mr-2" />
              Copy Content
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
