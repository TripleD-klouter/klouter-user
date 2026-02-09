import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { HelpTooltip } from "@/components/HelpTooltip";
import { ScheduleBatchDialog } from "@/components/ScheduleBatchDialog";
import { BatchStatusTracker } from "@/components/BatchStatusTracker";
import { PostDetailModal } from "@/components/PostDetailModal";
import { IndustryInsights } from "@/components/IndustryInsights";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useUser } from "@clerk/clerk-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { format, parseISO, formatDistanceToNow } from "date-fns";
import { useLocation } from "wouter";
import type { Post as PostType } from "@shared/schema";
import {
  Calendar as CalendarIcon,
  Clock,
  Plus,
  Loader2,
  Lightbulb,
  TrendingUp,
  TrendingDown,
  Target,
  User,
  Search,
  BarChart3,
  Sparkles,
  Filter,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  List,
  CheckCircle,
  XCircle,
  Edit,
  Trash2,
  Eye,
  Users,
  Linkedin,
  Twitter,
  Instagram,
  Facebook,
  Video,
  MessageCircle,
} from "lucide-react";

// ─── Calendar Tab Types ─────────────────────────────────────────────────────

interface CalendarStats {
  scheduledPosts: number;
  todaysPosts: number;
  thisWeekPosts: number;
  draftPosts: number;
}

interface UpcomingPost {
  id: string;
  batchId?: string;
  content: string;
  platforms: string[];
  profileIds?: string[];
  scheduledFor: string;
  status: string;
  approvalStatus?: string;
  postCount?: number;
}

interface CalendarSuggestion {
  dayOfWeek: number;
  timeOfDay: string;
  hour: number;
  platform: string;
  contentType: string;
  topics: string[];
  confidence: number;
  avgPerformanceScore: number;
  avgEngagementRate: number;
  sampleSize: number;
  recommendation: string;
}

interface CalendarInsights {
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

// ─── List Tab Types ─────────────────────────────────────────────────────────

interface HistoryPost {
  id: string;
  content: string;
  platform: string | null;
  status: string;
  performanceScore: string | null;
  engagementRate: string | null;
  contentType: string | null;
  topicsExtracted: string[] | null;
  userId: string;
  scheduledFor: string | null;
  publishedAt: string | null;
  contentRequestId: string | null;
  engagement: any;
  createdAt: string;
}

interface PaginatedPostsResponse {
  posts: HistoryPost[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ─── Approvals Tab Types ────────────────────────────────────────────────────

interface SocialProfile {
  id: string;
  platform: string;
  accountName: string;
  isConnected: boolean;
}

interface ProfileInfo {
  id: string;
  profileName: string;
  profileHandle: string | null;
  avatarUrl: string | null;
  platform?: string;
}

interface Approval {
  approval: {
    id: string;
    content: string;
    mediaUrls: string[] | null;
    platform: string;
    scheduledFor: string | null;
    approvalStatus: string;
    batchId: string | null;
    createdAt: string;
    rejectionReason: string | null;
    profileIds: string[] | null;
  };
  user: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string;
  } | null;
  profile: ProfileInfo | null;
  profiles: ProfileInfo[];
}

// ─── Shared Helpers ─────────────────────────────────────────────────────────

function parseContentText(content: string): string {
  if (!content) return "";
  try {
    const trimmed = content.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('"')) {
      try {
        const obj = JSON.parse(trimmed);
        let text = obj.post_text || obj.text || obj.content || "";
        if (typeof text === 'string') {
          text = text.replace(/\\n/g, '\n');
        }
        return text || JSON.stringify(obj, null, 2);
      } catch {
        let cleanStr = trimmed;
        if (cleanStr.startsWith('"') && cleanStr.endsWith('"')) {
          cleanStr = cleanStr.slice(1, -1);
        }
        cleanStr = cleanStr.replace(/\\"/g, '"');
        cleanStr = cleanStr.replace(/\\\\/g, '\\');
        try {
          const obj = JSON.parse(cleanStr);
          let text = obj.post_text || obj.text || obj.content || "";
          if (typeof text === 'string') {
            text = text.replace(/\\n/g, '\n');
          }
          return text || JSON.stringify(obj, null, 2);
        } catch {
          return content;
        }
      }
    }
    return content;
  } catch {
    return content;
  }
}

const platformIcons = {
  linkedin: { Icon: Linkedin, color: "text-blue-600" },
  twitter: { Icon: Twitter, color: "text-gray-800 dark:text-gray-200" },
  instagram: { Icon: Instagram, color: "text-pink-600" },
  facebook: { Icon: Facebook, color: "text-blue-700" },
  tiktok: { Icon: Video, color: "text-gray-900 dark:text-gray-100" },
  threads: { Icon: MessageCircle, color: "text-gray-800 dark:text-gray-200" },
};

const statusVariants = {
  pending_approval: { variant: "outline" as const, label: "Pending" },
  approved: { variant: "default" as const, label: "Approved" },
  rejected: { variant: "destructive" as const, label: "Rejected" },
};

// ─── Calendar Tab Component ─────────────────────────────────────────────────

function CalendarTab({
  isScheduleBatchDialogOpen,
  setIsScheduleBatchDialogOpen,
}: {
  isScheduleBatchDialogOpen: boolean;
  setIsScheduleBatchDialogOpen: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);

  const { data: stats, isLoading: statsLoading } = useQuery<CalendarStats>({
    queryKey: ["/api/calendar/stats"],
  });

  const { data: upcomingData, isLoading: upcomingLoading } = useQuery<{ upcoming: UpcomingPost[] }>({
    queryKey: ["/api/calendar/upcoming"],
  });

  const { data: insights, isLoading: insightsLoading } = useQuery<CalendarInsights>({
    queryKey: ["/api/calendar/suggestions"],
  });

  const isLoading = statsLoading || upcomingLoading;
  const upcoming = upcomingData?.upcoming || [];
  const hasSuggestions = insights && insights.suggestions.length > 0;

  const scheduleBatchMutation = useMutation({
    mutationFn: async ({ dates, postsPerDate, profileIds }: { dates: Date[]; postsPerDate: number; profileIds: string[] }) => {
      return await apiRequest('POST', '/api/posts/schedule-batch', {
        dates: dates.map(d => d.toISOString()),
        postsPerDate,
        profileIds,
      });
    },
    onSuccess: (data: any) => {
      toast({
        title: "Batch Scheduled Successfully",
        description: `Created ${data.totalRequests} scheduled posts. You'll receive notifications as they're generated.`,
      });
      queryClient.invalidateQueries({ queryKey: ['/api/calendar/stats'] });
      queryClient.invalidateQueries({ queryKey: ['/api/calendar/upcoming'] });
      setIsScheduleBatchDialogOpen(false);
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Batch Scheduling Failed",
        description: error.message || "Failed to schedule batch posts. Please try again.",
      });
    },
  });

  const handleScheduleBatch = (dates: Date[], postsPerDate: number, profileIds: string[]) => {
    scheduleBatchMutation.mutate({ dates, postsPerDate, profileIds });
  };

  return (
    <div className="space-y-4">
      <ScheduleBatchDialog
        open={isScheduleBatchDialogOpen}
        onOpenChange={setIsScheduleBatchDialogOpen}
        onSchedule={handleScheduleBatch}
        isScheduling={scheduleBatchMutation.isPending}
      />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Scheduled Posts</CardTitle>
            <CalendarIcon className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {isLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : stats?.scheduledPosts || 0}
            </div>
            <p className="text-xs text-muted-foreground">
              {stats?.scheduledPosts === 0 ? "No posts scheduled" : `${stats?.scheduledPosts} scheduled`}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Today's Posts</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {isLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : stats?.todaysPosts || 0}
            </div>
            <p className="text-xs text-muted-foreground">
              Posts scheduled for today
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">This Week</CardTitle>
            <CalendarIcon className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {isLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : stats?.thisWeekPosts || 0}
            </div>
            <p className="text-xs text-muted-foreground">
              Posts scheduled this week
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Draft Posts</CardTitle>
            <Plus className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {isLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : stats?.draftPosts || 0}
            </div>
            <p className="text-xs text-muted-foreground">
              Saved drafts
            </p>
          </CardContent>
        </Card>
      </div>

      <BatchStatusTracker />

      <Card>
        <CardHeader>
          <CardTitle>Upcoming Posts</CardTitle>
          <CardDescription>
            Your scheduled posts coming up next
          </CardDescription>
        </CardHeader>
        <CardContent>
          {upcomingLoading ? (
            <div className="h-[400px] flex items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin" />
            </div>
          ) : upcoming.length === 0 ? (
            <div className="h-[400px] flex items-center justify-center">
              <div className="text-center text-muted-foreground">
                <CalendarIcon className="mx-auto h-12 w-12 mb-4" />
                <h3 className="text-lg font-medium mb-2">No Scheduled Posts</h3>
                <p className="text-sm mb-4">Start by scheduling your first post to see it appear here.</p>
                <Button variant="outline" data-testid="button-create-first-post" onClick={() => setIsScheduleBatchDialogOpen(true)}>
                  <Plus className="mr-2 h-4 w-4" />
                  Schedule Your First Post
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 max-h-[400px] overflow-y-auto">
              {upcoming.map((post) => {
                const postKey = post.batchId || post.id;
                return (
                  <div key={postKey} className="border rounded-lg p-4 space-y-2" data-testid={`upcoming-post-${postKey}`}>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="outline" className="text-xs">
                          {format(parseISO(post.scheduledFor), 'MMM dd, yyyy HH:mm')}
                        </Badge>
                        <Badge variant="secondary" className="text-xs">
                          {post.status}
                        </Badge>
                        {post.approvalStatus === 'pending_approval' && (
                          <Badge variant="outline" className="text-xs border-yellow-500 text-yellow-700 dark:text-yellow-400">
                            Pending Approval
                          </Badge>
                        )}
                        {post.postCount && post.postCount > 1 && (
                          <Badge variant="default" className="text-xs">
                            {post.postCount} profiles
                          </Badge>
                        )}
                      </div>
                      <div className="flex gap-1 flex-wrap">
                        {post.platforms.map((platform) => (
                          <Badge key={platform} variant="outline" className="text-xs">
                            {platform}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <p className="text-sm text-muted-foreground">{post.content}</p>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Collapsible open={suggestionsOpen} onOpenChange={setSuggestionsOpen}>
        <CollapsibleTrigger asChild>
          <Button variant="outline" className="w-full justify-between" data-testid="button-toggle-suggestions">
            <span className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4" />
              AI Suggestions
            </span>
            <ChevronDown className={`h-4 w-4 transition-transform ${suggestionsOpen ? "rotate-180" : ""}`} />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-4 pt-4">
          {insightsLoading ? (
            <Card>
              <CardContent className="pt-6">
                <div className="h-[400px] flex items-center justify-center">
                  <div className="text-center">
                    <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4" />
                    <p className="text-sm text-muted-foreground">Analyzing your posting patterns...</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : !hasSuggestions ? (
            <Alert>
              <Lightbulb className="h-4 w-4" />
              <AlertTitle>Not Enough Data Yet</AlertTitle>
              <AlertDescription>
                We need at least 10 published posts with performance data to generate AI-powered calendar suggestions.
                Keep posting and check back soon for personalized recommendations!
              </AlertDescription>
            </Alert>
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <TrendingUp className="h-5 w-5" />
                      Best Posting Days
                    </CardTitle>
                    <CardDescription>Days with highest engagement</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      {insights!.bestPostingDays.slice(0, 3).map((day) => (
                        <div key={day.dayOfWeek} className="flex items-center justify-between gap-2 p-3 border rounded-lg">
                          <div>
                            <p className="font-medium">{day.day}</p>
                            <p className="text-xs text-muted-foreground">{day.postsCount} posts analyzed</p>
                          </div>
                          <Badge variant="secondary">
                            Score: {Math.round(day.avgScore)}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Clock className="h-5 w-5" />
                      Best Posting Times
                    </CardTitle>
                    <CardDescription>Time slots with best performance</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      {insights!.bestPostingTimes.slice(0, 3).map((time) => (
                        <div key={time.timeSlot} className="flex items-center justify-between gap-2 p-3 border rounded-lg">
                          <div>
                            <p className="font-medium">{time.timeSlot}</p>
                            <p className="text-xs text-muted-foreground">{time.postsCount} posts</p>
                          </div>
                          <Badge variant="secondary">
                            Score: {Math.round(time.avgScore)}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>

              {insights!.topPerformingContentTypes.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Target className="h-5 w-5" />
                      Top Content Types
                    </CardTitle>
                    <CardDescription>Content types that resonate with your audience</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="flex gap-2 flex-wrap">
                      {insights!.topPerformingContentTypes.map((type) => (
                        <Badge key={type.contentType} variant="outline" className="text-sm">
                          {type.contentType} (Score: {Math.round(type.avgScore)})
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Lightbulb className="h-5 w-5" />
                    Recommended Posting Schedule
                  </CardTitle>
                  <CardDescription>
                    AI-generated suggestions based on your past performance
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3 max-h-[500px] overflow-y-auto">
                    {insights!.suggestions.slice(0, 10).map((suggestion, index) => (
                      <div key={index} className="border rounded-lg p-4 space-y-2" data-testid={`suggestion-${index}`}>
                        <div className="flex items-center justify-between">
                          <p className="font-medium text-sm">{suggestion.recommendation}</p>
                          <Badge variant={suggestion.confidence >= 70 ? "default" : "secondary"}>
                            {suggestion.confidence}% confidence
                          </Badge>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="outline" className="text-xs">
                            Avg Score: {suggestion.avgPerformanceScore}
                          </Badge>
                          <Badge variant="outline" className="text-xs">
                            Engagement: {(suggestion.avgEngagementRate * 100).toFixed(2)}%
                          </Badge>
                          <Badge variant="outline" className="text-xs">
                            {suggestion.sampleSize} posts analyzed
                          </Badge>
                        </div>
                        {suggestion.topics.length > 0 && (
                          <div className="flex gap-1 flex-wrap">
                            <span className="text-xs text-muted-foreground">Topics:</span>
                            {suggestion.topics.map((topic) => (
                              <Badge key={topic} variant="secondary" className="text-xs">
                                {topic}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {insights!.platformRecommendations.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Platform-Specific Recommendations</CardTitle>
                    <CardDescription>Best days and times for each platform</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="grid gap-3 md:grid-cols-2">
                      {insights!.platformRecommendations.map((rec) => (
                        <div key={rec.platform} className="border rounded-lg p-4">
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <Badge variant="outline" className="capitalize">
                              {rec.platform}
                            </Badge>
                            <Badge variant="secondary">
                              Score: {Math.round(rec.avgScore)}
                            </Badge>
                          </div>
                          <p className="text-sm">
                            Best: <span className="font-medium">{rec.bestDay}</span> in the{' '}
                            <span className="font-medium">{rec.bestTime}</span>
                          </p>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

// ─── List Tab Component ─────────────────────────────────────────────────────

function ListTab() {
  const { user } = useUser();
  const { toast } = useToast();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [platformFilter, setPlatformFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [ownerFilter, setOwnerFilter] = useState<"all" | "my">("all");
  const [selectedPost, setSelectedPost] = useState<PostType | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;

  useEffect(() => {
    setCurrentPage(1);
  }, [ownerFilter]);

  const handlePostClick = (post: HistoryPost) => {
    setSelectedPost(post as unknown as PostType);
    setModalOpen(true);
  };

  const handleReusePattern = (post: PostType) => {
    toast({
      title: "Pattern Copied",
      description: "This post's successful pattern has been saved. Use it to guide your next AI-generated content!",
    });
    setModalOpen(false);
  };

  const { data: postsData, isLoading, isFetching } = useQuery<PaginatedPostsResponse>({
    queryKey: [`/api/posts?owner=${ownerFilter}&page=${currentPage}&limit=${pageSize}`],
  });

  const posts = postsData?.posts || [];

  const filteredPosts = posts.filter(post => {
    const matchesSearch = post.content.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === "all" || post.status === statusFilter;
    const matchesPlatform = platformFilter === "all" || post.platform === platformFilter;
    const matchesSource =
      sourceFilter === "all" ||
      (sourceFilter === "ai" && post.contentRequestId) ||
      (sourceFilter === "manual" && !post.contentRequestId);
    return matchesSearch && matchesStatus && matchesPlatform && matchesSource;
  });

  const totalPosts = postsData?.total ?? filteredPosts.length;
  const publishedPosts = filteredPosts.filter(p => p.status === "published").length;
  const avgScore = filteredPosts.length > 0
    ? filteredPosts.reduce((sum, p) => sum + parseFloat(p.performanceScore || '0'), 0) / filteredPosts.length
    : 0;

  const getScoreColor = (score: number) => {
    if (score >= 80) return "text-green-600 dark:text-green-400";
    if (score >= 60) return "text-blue-600 dark:text-blue-400";
    if (score >= 40) return "text-yellow-600 dark:text-yellow-400";
    return "text-red-600 dark:text-red-400";
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, any> = {
      draft: "secondary",
      scheduled: "default",
      published: "default",
      failed: "destructive",
    };
    return (
      <Badge variant={variants[status] || "secondary"} data-testid={`badge-status-${status}`}>
        {status}
      </Badge>
    );
  };

  const getPlatformBadge = (platform: string | null) => {
    if (!platform) return null;
    const colors: Record<string, string> = {
      linkedin: "bg-blue-600",
      twitter: "bg-sky-500",
      facebook: "bg-blue-700",
      instagram: "bg-pink-600",
    };
    return (
      <Badge
        className={`${colors[platform] || "bg-gray-600"} text-white`}
        data-testid={`badge-platform-${platform}`}
      >
        {platform}
      </Badge>
    );
  };

  if (isLoading) {
    return (
      <div>
        <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
          <Skeleton className="h-10 w-52 rounded-lg" />
        </div>
        <div className="grid gap-6 lg:grid-cols-[1fr_350px]">
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-3">
              {[1, 2, 3].map(i => (
                <Card key={i}>
                  <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-4 w-4 rounded" />
                  </CardHeader>
                  <CardContent>
                    <Skeleton className="h-8 w-16 mb-1" />
                    <Skeleton className="h-3 w-20" />
                  </CardContent>
                </Card>
              ))}
            </div>
            <Card>
              <CardHeader>
                <Skeleton className="h-6 w-24" />
              </CardHeader>
              <CardContent>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                  {[1, 2, 3, 4].map(i => (
                    <Skeleton key={i} className="h-9 w-full rounded-md" />
                  ))}
                </div>
              </CardContent>
            </Card>
            <div className="space-y-4">
              {[1, 2, 3, 4, 5, 6].map(i => (
                <Card key={i}>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0 space-y-3">
                        <Skeleton className="h-5 w-3/4" />
                        <div className="flex flex-wrap gap-2">
                          <Skeleton className="h-5 w-16 rounded-full" />
                          <Skeleton className="h-5 w-20 rounded-full" />
                          <Skeleton className="h-5 w-14 rounded-full" />
                        </div>
                      </div>
                      <div className="text-right space-y-1">
                        <Skeleton className="h-8 w-10 ml-auto" />
                        <Skeleton className="h-3 w-10 ml-auto" />
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-4">
                      <Skeleton className="h-4 w-28" />
                      <Skeleton className="h-4 w-36" />
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
          <div>
            <Skeleton className="h-96 w-full rounded-lg" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-end mb-6 flex-wrap gap-4">
        <Tabs value={ownerFilter} onValueChange={(v) => setOwnerFilter(v as "all" | "my")}>
          <TabsList>
            <TabsTrigger value="all" data-testid="toggle-all-posts">
              All Posts
            </TabsTrigger>
            <TabsTrigger value="my" data-testid="toggle-my-posts">
              My Posts
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_350px]">
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Posts</CardTitle>
                <BarChart3 className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-total-posts">{totalPosts}</div>
                <p className="text-xs text-muted-foreground">
                  {publishedPosts} published
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Avg Performance</CardTitle>
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className={`text-2xl font-bold ${getScoreColor(avgScore)}`} data-testid="stat-avg-score">
                  {avgScore.toFixed(1)}
                </div>
                <p className="text-xs text-muted-foreground">
                  Out of 100
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">AI Generated</CardTitle>
                <Sparkles className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-ai-posts">
                  {posts.filter(p => p.contentRequestId).length}
                </div>
                <p className="text-xs text-muted-foreground">
                  {posts.length > 0 ? Math.round((posts.filter(p => p.contentRequestId).length / posts.length) * 100) : 0}% of total
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Filter className="h-5 w-5" />
                Filters
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <div className="relative">
                  <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search posts..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-8"
                    data-testid="input-search"
                  />
                </div>

                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger data-testid="select-status">
                    <SelectValue placeholder="All statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All statuses</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                    <SelectItem value="scheduled">Scheduled</SelectItem>
                    <SelectItem value="published">Published</SelectItem>
                    <SelectItem value="failed">Failed</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={platformFilter} onValueChange={setPlatformFilter}>
                  <SelectTrigger data-testid="select-platform">
                    <SelectValue placeholder="All platforms" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All platforms</SelectItem>
                    <SelectItem value="linkedin">LinkedIn</SelectItem>
                    <SelectItem value="twitter">Twitter</SelectItem>
                    <SelectItem value="facebook">Facebook</SelectItem>
                    <SelectItem value="instagram">Instagram</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={sourceFilter} onValueChange={setSourceFilter}>
                  <SelectTrigger data-testid="select-source">
                    <SelectValue placeholder="All sources" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All sources</SelectItem>
                    <SelectItem value="manual">Manual</SelectItem>
                    <SelectItem value="ai">AI Generated</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-4 relative">
            {isFetching && !isLoading && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground pb-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading posts...</span>
              </div>
            )}

            {filteredPosts.length === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <BarChart3 className="h-12 w-12 text-muted-foreground mb-4" />
                  <h3 className="text-lg font-medium mb-2">No posts found</h3>
                  <p className="text-muted-foreground text-center">
                    {searchQuery || statusFilter !== "all" || platformFilter !== "all" || sourceFilter !== "all"
                      ? "Try adjusting your filters"
                      : "Start by creating your first post"}
                  </p>
                </CardContent>
              </Card>
            ) : (
              filteredPosts.map((post) => (
                <Card
                  key={post.id}
                  className="hover-elevate cursor-pointer"
                  onClick={() => handlePostClick(post)}
                  data-testid={`card-post-${post.id}`}
                >
                  <CardHeader>
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <CardTitle className="text-lg line-clamp-2 mb-2">
                          {post.content.substring(0, 100)}
                          {post.content.length > 100 && '...'}
                        </CardTitle>
                        <div className="flex flex-wrap gap-2">
                          {getStatusBadge(post.status)}
                          {getPlatformBadge(post.platform)}
                          {post.contentRequestId && (
                            <Badge variant="outline" className="gap-1" data-testid={`badge-ai-${post.id}`}>
                              <Sparkles className="h-3 w-3" />
                              AI
                            </Badge>
                          )}
                          {post.contentType && (
                            <Badge variant="outline" data-testid={`badge-type-${post.contentType}`}>
                              {post.contentType}
                            </Badge>
                          )}
                        </div>
                      </div>

                      {post.performanceScore && (
                        <div className="text-right">
                          <div className={`text-2xl font-bold ${getScoreColor(parseFloat(post.performanceScore))}`} data-testid={`score-${post.id}`}>
                            {parseFloat(post.performanceScore).toFixed(0)}
                          </div>
                          <div className="text-xs text-muted-foreground">Score</div>
                        </div>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                      {post.publishedAt && (
                        <div className="flex items-center gap-1">
                          <CalendarIcon className="h-4 w-4" />
                          {formatDistanceToNow(new Date(post.publishedAt), { addSuffix: true })}
                        </div>
                      )}
                      {post.engagement && (
                        <div className="flex items-center gap-1">
                          <TrendingUp className="h-4 w-4" />
                          {post.engagement.engagement?.likes || 0} likes,{' '}
                          {post.engagement.engagement?.comments || 0} comments
                        </div>
                      )}
                      {post.topicsExtracted && post.topicsExtracted.length > 0 && (
                        <div className="flex items-center gap-1 flex-wrap">
                          {post.topicsExtracted.slice(0, 3).map((topic, idx) => (
                            <Badge key={idx} variant="secondary" className="text-xs">
                              {topic}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))
            )}

            {postsData && postsData.totalPages > 1 && (
              <div className="flex items-center justify-between gap-4 pt-4 flex-wrap">
                <p className="text-sm text-muted-foreground">
                  Showing {((currentPage - 1) * pageSize) + 1}-{Math.min(currentPage * pageSize, postsData.total)} of {postsData.total} posts
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    disabled={currentPage === 1 || isFetching}
                  >
                    <ChevronLeft className="h-4 w-4 mr-1" />
                    Previous
                  </Button>
                  <span className="text-sm text-muted-foreground">
                    Page {currentPage} of {postsData.totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(p => Math.min(postsData.totalPages, p + 1))}
                    disabled={currentPage === postsData.totalPages || isFetching}
                  >
                    Next
                    <ChevronRight className="h-4 w-4 ml-1" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <IndustryInsights />
        </div>
      </div>

      <PostDetailModal
        post={selectedPost}
        open={modalOpen}
        onOpenChange={setModalOpen}
        onReusePattern={handleReusePattern}
      />
    </div>
  );
}

// ─── Approvals Tab Component ────────────────────────────────────────────────

function ApprovalsTab() {
  const [selectedTab, setSelectedTab] = useState("pending_approval");
  const [editingApproval, setEditingApproval] = useState<Approval | null>(null);
  const [editedContent, setEditedContent] = useState("");
  const [editedProfileIds, setEditedProfileIds] = useState<string[]>([]);
  const [rejectingApproval, setRejectingApproval] = useState<Approval | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [viewingApproval, setViewingApproval] = useState<Approval | null>(null);
  const [selectedApprovalIds, setSelectedApprovalIds] = useState<string[]>([]);
  const [bulkProfileDialogOpen, setBulkProfileDialogOpen] = useState(false);
  const [bulkProfileIds, setBulkProfileIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;
  const { toast } = useToast();

  const { data: accountsData } = useQuery<{ accounts: SocialProfile[] }>({
    queryKey: ['/api/social/accounts'],
    enabled: !!editingApproval || bulkProfileDialogOpen,
  });
  const connectedProfiles = accountsData?.accounts?.filter(p => p.isConnected) || [];

  const handleTabChange = (value: string) => {
    setSelectedTab(value);
    setSelectedApprovalIds([]);
    setCurrentPage(1);
  };

  const toggleApprovalSelection = (approvalId: string) => {
    setSelectedApprovalIds(prev =>
      prev.includes(approvalId)
        ? prev.filter(id => id !== approvalId)
        : [...prev, approvalId]
    );
  };

  const selectAllPending = () => {
    const pendingApprovalsList = approvals.filter(a => a.approval.approvalStatus === 'pending_approval');
    if (selectedApprovalIds.length === pendingApprovalsList.length) {
      setSelectedApprovalIds([]);
    } else {
      setSelectedApprovalIds(pendingApprovalsList.map(a => a.approval.id));
    }
  };

  const toggleBulkProfile = (profileId: string) => {
    setBulkProfileIds(prev =>
      prev.includes(profileId)
        ? prev.filter(id => id !== profileId)
        : [...prev, profileId]
    );
  };

  const { data: approvalsData, isLoading, isFetching } = useQuery<{
    approvals: Approval[];
    pendingCount: number;
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }>({
    queryKey: selectedTab !== 'all'
      ? [`/api/post-approvals?status=${selectedTab}&page=${currentPage}&limit=${pageSize}`]
      : [`/api/post-approvals?page=${currentPage}&limit=${pageSize}`],
  });

  const approvals = approvalsData?.approvals || [];
  const pendingCount = approvalsData?.pendingCount || 0;
  const pendingApprovals = approvals.filter(a => a.approval.approvalStatus === 'pending_approval');

  const approveMutation = useMutation({
    mutationFn: (approvalId: string) =>
      apiRequest('PATCH', `/api/post-approvals/${approvalId}/approve`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals'] });
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals/count'] });
      toast({
        title: "Post approved",
        description: "The post has been approved and created successfully.",
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Approval failed",
        description: error.message || "Failed to approve post.",
      });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ approvalId, reason }: { approvalId: string; reason: string }) =>
      apiRequest('PATCH', `/api/post-approvals/${approvalId}/reject`, { reason }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals'] });
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals/count'] });
      setRejectingApproval(null);
      setRejectionReason("");
      toast({
        title: "Post rejected",
        description: "The post has been rejected.",
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Rejection failed",
        description: error.message || "Failed to reject post.",
      });
    },
  });

  const editMutation = useMutation({
    mutationFn: ({ approvalId, content, profileIds }: { approvalId: string; content: string; profileIds?: string[] }) =>
      apiRequest('PATCH', `/api/post-approvals/${approvalId}`, { content, profileIds }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals'] });
      setEditingApproval(null);
      setEditedContent("");
      setEditedProfileIds([]);
      toast({
        title: "Approval updated",
        description: "The post content has been updated.",
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Update failed",
        description: error.message || "Failed to update approval.",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (approvalId: string) =>
      apiRequest('DELETE', `/api/post-approvals/${approvalId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals'] });
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals/count'] });
      toast({
        title: "Approval deleted",
        description: "The approval has been removed.",
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Deletion failed",
        description: error.message || "Failed to delete approval.",
      });
    },
  });

  const bulkUpdateMutation = useMutation({
    mutationFn: async ({ approvalIds, profileIds }: { approvalIds: string[]; profileIds: string[] }) => {
      const results = await Promise.all(
        approvalIds.map(id => apiRequest('PATCH', `/api/post-approvals/${id}`, { profileIds }))
      );
      return results;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals'] });
      setBulkProfileDialogOpen(false);
      setSelectedApprovalIds([]);
      setBulkProfileIds([]);
      toast({
        title: "Profiles updated",
        description: `Updated profiles for ${selectedApprovalIds.length} post(s).`,
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Bulk update failed",
        description: error.message || "Failed to update profiles.",
      });
    },
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: async (approvalIds: string[]) => {
      const response = await apiRequest('POST', '/api/post-approvals/bulk-delete', { approvalIds });
      return await response.json();
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals'] });
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals/count'] });
      setSelectedApprovalIds([]);
      toast({
        title: "Posts deleted",
        description: data.message || `Deleted ${data.deletedCount} post(s).`,
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Bulk delete failed",
        description: error.message || "Failed to delete posts.",
      });
    },
  });

  const handleBulkDelete = () => {
    if (selectedApprovalIds.length === 0) return;
    bulkDeleteMutation.mutate(selectedApprovalIds);
  };

  const handleBulkProfileUpdate = () => {
    if (selectedApprovalIds.length === 0 || bulkProfileIds.length === 0) {
      toast({
        variant: "destructive",
        title: "Selection required",
        description: "Please select posts and at least one profile.",
      });
      return;
    }
    bulkUpdateMutation.mutate({
      approvalIds: selectedApprovalIds,
      profileIds: bulkProfileIds,
    });
  };

  const openBulkProfileDialog = () => {
    setBulkProfileIds([]);
    setBulkProfileDialogOpen(true);
  };

  const handleApprove = (approvalId: string) => {
    approveMutation.mutate(approvalId);
  };

  const handleReject = () => {
    if (!rejectingApproval || !rejectionReason.trim()) {
      toast({
        variant: "destructive",
        title: "Rejection reason required",
        description: "Please provide a reason for rejection.",
      });
      return;
    }
    rejectMutation.mutate({
      approvalId: rejectingApproval.approval.id,
      reason: rejectionReason,
    });
  };

  const handleEdit = () => {
    if (!editingApproval || !editedContent.trim()) {
      toast({
        variant: "destructive",
        title: "Content required",
        description: "Please provide content for the post.",
      });
      return;
    }
    editMutation.mutate({
      approvalId: editingApproval.approval.id,
      content: editedContent,
      profileIds: editedProfileIds.length > 0 ? editedProfileIds : undefined,
    });
  };

  const handleDelete = (approvalId: string) => {
    if (confirm("Are you sure you want to delete this approval? This action cannot be undone.")) {
      deleteMutation.mutate(approvalId);
    }
  };

  const openEditDialog = (approval: Approval) => {
    setEditingApproval(approval);
    setEditedContent(parseContentText(approval.approval.content));
    const existingIds = approval.approval.profileIds || (approval.profile?.id ? [approval.profile.id] : []);
    setEditedProfileIds(existingIds);
  };

  const handleProfileToggle = (profileId: string) => {
    setEditedProfileIds(prev =>
      prev.includes(profileId)
        ? prev.filter(id => id !== profileId)
        : [...prev, profileId]
    );
  };

  const openRejectDialog = (approval: Approval) => {
    setRejectingApproval(approval);
    setRejectionReason("");
  };

  const renderApprovalCard = (item: Approval) => {
    const { approval, user, profile, profiles } = item;
    const platformKey = approval.platform as keyof typeof platformIcons;
    const platformData = platformIcons[platformKey] || platformIcons.linkedin;
    const PlatformIcon = platformData.Icon;
    const statusData = statusVariants[approval.approvalStatus as keyof typeof statusVariants] || statusVariants.pending_approval;
    const displayContent = parseContentText(approval.content);
    const displayProfiles = profiles && profiles.length > 0 ? profiles : (profile ? [profile] : []);
    const profilesDisplay = displayProfiles.length > 0
      ? displayProfiles.map(p => p.profileName).join(", ")
      : "No Profile Selected";
    const isSelected = selectedApprovalIds.includes(approval.id);
    const isPending = approval.approvalStatus === 'pending_approval';

    return (
      <Card
        key={approval.id}
        className={`hover-elevate cursor-pointer ${isSelected ? 'ring-2 ring-primary' : ''}`}
        data-testid={`card-approval-${approval.id}`}
        onClick={() => setViewingApproval(item)}
      >
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {isPending && (
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => toggleApprovalSelection(approval.id)}
                  onClick={(e) => e.stopPropagation()}
                  className="h-4 w-4 rounded border-gray-300 cursor-pointer flex-shrink-0"
                  data-testid={`checkbox-approval-${approval.id}`}
                />
              )}
              <div className="flex -space-x-1 flex-shrink-0">
                {displayProfiles.length > 0 ? (
                  displayProfiles.slice(0, 3).map((p, idx) => {
                    const pKey = (p.platform || approval.platform) as keyof typeof platformIcons;
                    const pData = platformIcons[pKey] || platformIcons.linkedin;
                    const PIco = pData.Icon;
                    return <PIco key={idx} className={`${pData.color} bg-background rounded-full`} size={18} />;
                  })
                ) : (
                  <PlatformIcon className={`${platformData.color}`} size={20} />
                )}
                {displayProfiles.length > 3 && (
                  <span className="text-xs text-muted-foreground ml-1">+{displayProfiles.length - 3}</span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <CardTitle className="text-sm font-medium truncate" data-testid={`text-profile-${approval.id}`}>
                  {profilesDisplay}
                </CardTitle>
                {displayProfiles.length === 1 && displayProfiles[0]?.profileHandle && (
                  <CardDescription className="text-xs truncate">
                    {displayProfiles[0].profileHandle}
                  </CardDescription>
                )}
                {displayProfiles.length > 1 && (
                  <CardDescription className="text-xs truncate">
                    {displayProfiles.length} profiles selected
                  </CardDescription>
                )}
              </div>
            </div>
            <Badge variant={statusData.variant} className="flex-shrink-0" data-testid={`badge-status-${approval.id}`}>
              {statusData.label}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="pb-3">
          <p className="text-sm text-muted-foreground line-clamp-3 whitespace-pre-wrap" data-testid={`text-content-${approval.id}`}>
            {displayContent.slice(0, 200)}
            {displayContent.length > 200 && "..."}
          </p>
          {approval.scheduledFor && (
            <div className="flex items-center gap-1 mt-2 text-xs text-muted-foreground">
              <Clock size={14} />
              <span data-testid={`text-scheduled-${approval.id}`}>
                {format(new Date(approval.scheduledFor), "MMM d, yyyy 'at' h:mm a")}
              </span>
            </div>
          )}
          {user && (
            <p className="text-xs text-muted-foreground mt-2">
              By: {user.firstName && user.lastName ? `${user.firstName} ${user.lastName}` : user.email}
            </p>
          )}
          {approval.rejectionReason && (
            <div className="mt-2 p-2 bg-destructive/10 rounded text-xs text-destructive">
              <strong>Rejection reason:</strong> {approval.rejectionReason}
            </div>
          )}
        </CardContent>
        <CardFooter className="flex gap-2 flex-wrap" onClick={(e) => e.stopPropagation()}>
          {approval.approvalStatus === 'pending_approval' && (
            <>
              <Button
                size="sm"
                onClick={(e) => { e.stopPropagation(); handleApprove(approval.id); }}
                disabled={approveMutation.isPending}
                data-testid={`button-approve-${approval.id}`}
              >
                <CheckCircle size={14} className="mr-1" />
                Approve
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={(e) => { e.stopPropagation(); openRejectDialog(item); }}
                disabled={rejectMutation.isPending}
                data-testid={`button-reject-${approval.id}`}
              >
                <XCircle size={14} className="mr-1" />
                Reject
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={(e) => { e.stopPropagation(); openEditDialog(item); }}
                disabled={editMutation.isPending}
                data-testid={`button-edit-${approval.id}`}
              >
                <Edit size={14} className="mr-1" />
                Edit
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={(e) => { e.stopPropagation(); handleDelete(approval.id); }}
            disabled={deleteMutation.isPending}
            className="ml-auto"
            data-testid={`button-delete-${approval.id}`}
          >
            <Trash2 size={14} />
          </Button>
        </CardFooter>
      </Card>
    );
  };

  const renderContent = () => {
    if (isLoading) {
      return (
        <div className="space-y-6" data-testid="loading-state">
          <div className="flex gap-2">
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-9 w-24" />
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Card key={i}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-1">
                      <Skeleton className="h-5 w-5 rounded-full" />
                      <div className="flex-1">
                        <Skeleton className="h-4 w-32 mb-1" />
                        <Skeleton className="h-3 w-20" />
                      </div>
                    </div>
                    <Skeleton className="h-5 w-16" />
                  </div>
                </CardHeader>
                <CardContent className="pb-3">
                  <Skeleton className="h-3 w-full mb-2" />
                  <Skeleton className="h-3 w-full mb-2" />
                  <Skeleton className="h-3 w-3/4" />
                </CardContent>
                <CardFooter className="flex gap-2">
                  <Skeleton className="h-8 w-20" />
                  <Skeleton className="h-8 w-20" />
                  <Skeleton className="h-8 w-16" />
                </CardFooter>
              </Card>
            ))}
          </div>
        </div>
      );
    }

    if (approvals.length === 0) {
      return (
        <Card className="p-8">
          <div className="text-center">
            <h3 className="text-lg font-semibold mb-2" data-testid="text-empty-state">
              No approvals found
            </h3>
            <p className="text-sm text-muted-foreground">
              {selectedTab === 'all'
                ? "There are no post approvals yet."
                : `There are no ${selectedTab.replace('_', ' ')} approvals.`}
            </p>
          </div>
        </Card>
      );
    }

    return (
      <>
        {isFetching && !isLoading && (
          <div className="flex items-center justify-center py-2">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            <span className="text-sm text-muted-foreground ml-2">Updating...</span>
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {approvals.map(renderApprovalCard)}
        </div>
        {approvalsData && approvalsData.totalPages > 1 && (
          <div className="flex items-center justify-between gap-4 pt-4">
            <p className="text-sm text-muted-foreground">
              Showing {((currentPage - 1) * pageSize) + 1}-{Math.min(currentPage * pageSize, approvalsData.total)} of {approvalsData.total} items
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1 || isFetching}
                data-testid="button-prev-page"
              >
                Previous
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {currentPage} of {approvalsData.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(p => Math.min(approvalsData.totalPages, p + 1))}
                disabled={currentPage === approvalsData.totalPages || isFetching}
                data-testid="button-next-page"
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </>
    );
  };

  const isBulkOperationInProgress = bulkDeleteMutation.isPending || bulkUpdateMutation.isPending;

  return (
    <div className="relative">
      {isBulkOperationInProgress && (
        <div className="absolute inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center" data-testid="loading-overlay">
          <div className="flex flex-col items-center gap-4 p-6 bg-card rounded-lg border shadow-lg">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <div className="text-center">
              <p className="font-semibold text-lg">
                {bulkDeleteMutation.isPending ? "Deleting posts..." : "Updating posts..."}
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                Processing {selectedApprovalIds.length} item(s). Please wait.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-6">
        <Tabs value={selectedTab} onValueChange={handleTabChange} data-testid="tabs-filter">
          <TabsList>
            <TabsTrigger value="all" data-testid="tab-all">All</TabsTrigger>
            <TabsTrigger value="pending_approval" data-testid="tab-pending">Pending</TabsTrigger>
            <TabsTrigger value="approved" data-testid="tab-approved">Approved</TabsTrigger>
            <TabsTrigger value="rejected" data-testid="tab-rejected">Rejected</TabsTrigger>
          </TabsList>

          {pendingApprovals.length > 0 && (
            <div className="flex items-center gap-3 mt-4 p-3 bg-muted/50 rounded-md border">
              <input
                type="checkbox"
                checked={selectedApprovalIds.length > 0 && selectedApprovalIds.length === pendingApprovals.length}
                onChange={() => {
                  if (selectedApprovalIds.length === pendingApprovals.length) {
                    setSelectedApprovalIds([]);
                  } else {
                    setSelectedApprovalIds(pendingApprovals.map(a => a.approval.id));
                  }
                }}
                className="h-4 w-4 rounded border-gray-300 cursor-pointer"
                data-testid="checkbox-select-all"
              />
              <span className="text-sm">
                {selectedApprovalIds.length === 0
                  ? `Select all ${pendingApprovals.length} pending posts`
                  : selectedApprovalIds.length === pendingApprovals.length
                    ? `All ${pendingApprovals.length} pending posts selected`
                    : `${selectedApprovalIds.length} of ${pendingApprovals.length} selected`
                }
              </span>
            </div>
          )}

          {selectedApprovalIds.length > 0 && (
            <div className="flex items-center gap-3 mt-2 p-3 bg-primary/10 rounded-md border border-primary/20">
              <span className="text-sm font-medium">{selectedApprovalIds.length} selected</span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={openBulkProfileDialog}
                  data-testid="button-bulk-assign-profiles"
                >
                  <Users className="h-4 w-4 mr-1" />
                  Assign Profiles
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={handleBulkDelete}
                  disabled={bulkDeleteMutation.isPending}
                  data-testid="button-bulk-delete"
                >
                  <Trash2 className="h-4 w-4 mr-1" />
                  {bulkDeleteMutation.isPending ? "Deleting..." : "Delete Selected"}
                </Button>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setSelectedApprovalIds([])}
                className="ml-auto"
                data-testid="button-clear-selection"
              >
                Clear Selection
              </Button>
            </div>
          )}

          <TabsContent value={selectedTab} className="mt-6">
            {renderContent()}
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={!!editingApproval} onOpenChange={(open) => !open && setEditingApproval(null)}>
        <DialogContent data-testid="dialog-edit">
          <DialogHeader>
            <DialogTitle>Edit Approval Content</DialogTitle>
            <DialogDescription>
              Make changes to the post content. The approval status will remain pending.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Target Profiles</Label>
              <p className="text-xs text-muted-foreground mb-2">Select one or more profiles to post to</p>
              <div className="space-y-2 max-h-48 overflow-y-auto border rounded-md p-3">
                {connectedProfiles.map((profile) => {
                  const platformKey = profile.platform as keyof typeof platformIcons;
                  const platformData = platformIcons[platformKey] || platformIcons.linkedin;
                  const PlatformIcon = platformData.Icon;
                  const isSelected = editedProfileIds.includes(profile.id);
                  return (
                    <div
                      key={profile.id}
                      className={`flex items-center gap-3 p-2 rounded-md cursor-pointer hover-elevate ${isSelected ? 'bg-primary/10 border border-primary/30' : 'border border-transparent'}`}
                      onClick={() => handleProfileToggle(profile.id)}
                      data-testid={`checkbox-profile-${profile.id}`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={(e) => { e.stopPropagation(); handleProfileToggle(profile.id); }}
                        onClick={(e) => e.stopPropagation()}
                        className="h-4 w-4 rounded border-gray-300 cursor-pointer"
                      />
                      <PlatformIcon className={`h-4 w-4 ${platformData.color} flex-shrink-0`} />
                      <span className="text-sm">{profile.accountName}</span>
                    </div>
                  );
                })}
              </div>
              {connectedProfiles.length === 0 && (
                <p className="text-xs text-muted-foreground">No connected profiles available.</p>
              )}
              {editedProfileIds.length > 0 && (
                <p className="text-xs text-muted-foreground">{editedProfileIds.length} profile(s) selected</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="content">Post Content</Label>
              <Textarea
                id="content"
                value={editedContent}
                onChange={(e) => setEditedContent(e.target.value)}
                rows={8}
                placeholder="Enter post content..."
                data-testid="textarea-edit-content"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingApproval(null)} data-testid="button-cancel-edit">
              Cancel
            </Button>
            <Button onClick={handleEdit} disabled={editMutation.isPending} data-testid="button-save-edit">
              {editMutation.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!rejectingApproval} onOpenChange={(open) => !open && setRejectingApproval(null)}>
        <DialogContent data-testid="dialog-reject">
          <DialogHeader>
            <DialogTitle>Reject Post</DialogTitle>
            <DialogDescription>
              Please provide a reason for rejecting this post.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="reason">Rejection Reason</Label>
              <Textarea
                id="reason"
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                rows={4}
                placeholder="Enter reason for rejection..."
                data-testid="textarea-rejection-reason"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectingApproval(null)} data-testid="button-cancel-reject">
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleReject}
              disabled={rejectMutation.isPending}
              data-testid="button-confirm-reject"
            >
              {rejectMutation.isPending ? "Rejecting..." : "Reject Post"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewingApproval} onOpenChange={(open) => !open && setViewingApproval(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh]" data-testid="dialog-view">
          <DialogHeader>
            <div className="flex items-center gap-2">
              {viewingApproval && (() => {
                const platformKey = viewingApproval.approval.platform as keyof typeof platformIcons;
                const platformData = platformIcons[platformKey] || platformIcons.linkedin;
                const PlatformIcon = platformData.Icon;
                return <PlatformIcon className={platformData.color} size={20} />;
              })()}
              <DialogTitle>
                {viewingApproval?.profile?.profileName || "Post Content"}
              </DialogTitle>
            </div>
            <DialogDescription>
              {viewingApproval?.approval.scheduledFor && (
                <span className="flex items-center gap-1">
                  <Clock size={14} />
                  Scheduled for {format(new Date(viewingApproval.approval.scheduledFor), "MMM d, yyyy 'at' h:mm a")}
                </span>
              )}
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="max-h-[50vh]">
            <div className="py-4">
              <p className="text-sm whitespace-pre-wrap leading-relaxed" data-testid="text-view-content">
                {viewingApproval && parseContentText(viewingApproval.approval.content)}
              </p>
            </div>
          </ScrollArea>
          <DialogFooter className="flex gap-2 flex-wrap sm:flex-nowrap">
            {viewingApproval?.approval.approvalStatus === 'pending_approval' && (
              <>
                <Button
                  onClick={() => {
                    handleApprove(viewingApproval.approval.id);
                    setViewingApproval(null);
                  }}
                  disabled={approveMutation.isPending}
                  data-testid="button-view-approve"
                >
                  <CheckCircle size={14} className="mr-1" />
                  Approve
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => {
                    setViewingApproval(null);
                    if (viewingApproval) openRejectDialog(viewingApproval);
                  }}
                  data-testid="button-view-reject"
                >
                  <XCircle size={14} className="mr-1" />
                  Reject
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setViewingApproval(null);
                    if (viewingApproval) openEditDialog(viewingApproval);
                  }}
                  data-testid="button-view-edit"
                >
                  <Edit size={14} className="mr-1" />
                  Edit
                </Button>
              </>
            )}
            <Button variant="ghost" onClick={() => setViewingApproval(null)} data-testid="button-close-view">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={bulkProfileDialogOpen} onOpenChange={setBulkProfileDialogOpen}>
        <DialogContent data-testid="dialog-bulk-profiles">
          <DialogHeader>
            <DialogTitle>Assign Profiles to {selectedApprovalIds.length} Post(s)</DialogTitle>
            <DialogDescription>
              Select which social profiles should receive the selected posts.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Label className="mb-2 block">Select Profiles</Label>
            <div className="space-y-2 max-h-60 overflow-y-auto border rounded-md p-3">
              {connectedProfiles.map((profile) => {
                const platformKey = profile.platform as keyof typeof platformIcons;
                const platformData = platformIcons[platformKey] || platformIcons.linkedin;
                const PlatformIcon = platformData.Icon;
                const isSelected = bulkProfileIds.includes(profile.id);
                return (
                  <div
                    key={profile.id}
                    className={`flex items-center gap-3 p-2 rounded-md cursor-pointer hover-elevate ${isSelected ? 'bg-primary/10 border border-primary/30' : 'border border-transparent'}`}
                    onClick={() => toggleBulkProfile(profile.id)}
                    data-testid={`checkbox-bulk-profile-${profile.id}`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={(e) => { e.stopPropagation(); toggleBulkProfile(profile.id); }}
                      onClick={(e) => e.stopPropagation()}
                      className="h-4 w-4 rounded border-gray-300 cursor-pointer"
                    />
                    <PlatformIcon className={`h-4 w-4 ${platformData.color} flex-shrink-0`} />
                    <span className="text-sm">{profile.accountName}</span>
                  </div>
                );
              })}
            </div>
            {connectedProfiles.length === 0 && (
              <p className="text-sm text-muted-foreground">No connected profiles available.</p>
            )}
            {bulkProfileIds.length > 0 && (
              <p className="text-xs text-muted-foreground mt-2">{bulkProfileIds.length} profile(s) selected</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkProfileDialogOpen(false)} data-testid="button-cancel-bulk">
              Cancel
            </Button>
            <Button
              onClick={handleBulkProfileUpdate}
              disabled={bulkUpdateMutation.isPending || bulkProfileIds.length === 0}
              data-testid="button-apply-bulk"
            >
              {bulkUpdateMutation.isPending ? "Updating..." : `Apply to ${selectedApprovalIds.length} Post(s)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Main Posts Page ────────────────────────────────────────────────────────

export default function Posts() {
  const [isScheduleBatchDialogOpen, setIsScheduleBatchDialogOpen] = useState(false);

  const validTabs = ["calendar", "list", "approvals"];
  const getTabFromUrl = () => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    return tab && validTabs.includes(tab) ? tab : "calendar";
  };

  const [activeTab, setActiveTab] = useState(getTabFromUrl);

  useEffect(() => {
    const handlePopState = () => {
      setActiveTab(getTabFromUrl());
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const handleTabChange = (value: string) => {
    setActiveTab(value);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", value);
    window.history.pushState({}, "", url.toString());
  };

  const { data: approvalCountData } = useQuery<{ pendingCount: number }>({
    queryKey: ['/api/post-approvals/count'],
  });
  const pendingApprovalCount = approvalCountData?.pendingCount || 0;

  return (
    <div className="flex-1 space-y-6 p-4 md:p-8 pt-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-3xl font-bold tracking-tight" data-testid="heading-posts">Posts</h2>
          <p className="text-muted-foreground">
            Manage, review, and track all your social media content
          </p>
        </div>
        <Button
          onClick={() => setIsScheduleBatchDialogOpen(true)}
          data-testid="button-schedule-post"
        >
          <Plus className="mr-2 h-4 w-4" />
          Schedule Post
        </Button>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList className="h-11">
          <TabsTrigger value="calendar" className="px-6 text-sm" data-testid="tab-calendar">
            <CalendarIcon className="mr-2 h-4 w-4" />
            Calendar
          </TabsTrigger>
          <TabsTrigger value="list" className="px-6 text-sm" data-testid="tab-list">
            <List className="mr-2 h-4 w-4" />
            List
          </TabsTrigger>
          <TabsTrigger value="approvals" className="px-6 text-sm" data-testid="tab-approvals">
            <CheckCircle className="mr-2 h-4 w-4" />
            Approvals
            {pendingApprovalCount > 0 && (
              <Badge variant="destructive" className="ml-2 text-xs" data-testid="badge-approval-count">
                {pendingApprovalCount}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>
        <HelpTooltip content="Use Calendar to schedule posts, List to browse your post history, and Approvals to review AI-generated content before publishing." />

        <TabsContent value="calendar" className="mt-6">
          <CalendarTab
            isScheduleBatchDialogOpen={isScheduleBatchDialogOpen}
            setIsScheduleBatchDialogOpen={setIsScheduleBatchDialogOpen}
          />
        </TabsContent>

        <TabsContent value="list" className="mt-6">
          <ListTab />
        </TabsContent>

        <TabsContent value="approvals" className="mt-6">
          <ApprovalsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
