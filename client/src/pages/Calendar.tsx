import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Calendar as CalendarIcon, Clock, Plus, Loader2, Lightbulb, TrendingUp, Target } from "lucide-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ScheduleBatchDialog } from "@/components/ScheduleBatchDialog";
import { BatchStatusTracker } from "@/components/BatchStatusTracker";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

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

export default function Calendar() {
  const [isScheduleBatchDialogOpen, setIsScheduleBatchDialogOpen] = useState(false);
  const { toast } = useToast();

  // Fetch calendar statistics
  const { data: stats, isLoading: statsLoading } = useQuery<CalendarStats>({
    queryKey: ["/api/calendar/stats"],
  });

  // Fetch upcoming posts
  const { data: upcomingData, isLoading: upcomingLoading } = useQuery<{ upcoming: UpcomingPost[] }>({
    queryKey: ["/api/calendar/upcoming"],
  });

  // Fetch AI-powered calendar suggestions
  const { data: insights, isLoading: insightsLoading } = useQuery<CalendarInsights>({
    queryKey: ["/api/calendar/suggestions"],
  });

  const isLoading = statsLoading || upcomingLoading;
  const upcoming = upcomingData?.upcoming || [];
  const hasSuggestions = insights && insights.suggestions.length > 0;

  // Batch scheduling mutation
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
    <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
      <div className="flex items-center justify-between space-y-2">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Calendar</h2>
          <p className="text-muted-foreground">
            Schedule and manage your social media posts
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Button 
            onClick={() => setIsScheduleBatchDialogOpen(true)}
            data-testid="button-schedule-post"
          >
            <Plus className="mr-2 h-4 w-4" />
            Schedule Post
          </Button>
        </div>
      </div>

      <ScheduleBatchDialog
        open={isScheduleBatchDialogOpen}
        onOpenChange={setIsScheduleBatchDialogOpen}
        onSchedule={handleScheduleBatch}
        isScheduling={scheduleBatchMutation.isPending}
      />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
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
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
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
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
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
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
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

      <Tabs defaultValue="schedule" className="space-y-4">
        <TabsList>
          <TabsTrigger value="schedule" data-testid="tab-schedule">
            <CalendarIcon className="mr-2 h-4 w-4" />
            Schedule
          </TabsTrigger>
          <TabsTrigger value="suggestions" data-testid="tab-suggestions">
            <Lightbulb className="mr-2 h-4 w-4" />
            AI Suggestions
          </TabsTrigger>
        </TabsList>

        <TabsContent value="schedule" className="space-y-4">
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
                    <Button variant="outline" data-testid="button-create-first-post">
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
        </TabsContent>

        <TabsContent value="suggestions" className="space-y-4">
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
                      {insights.bestPostingDays.slice(0, 3).map((day) => (
                        <div key={day.dayOfWeek} className="flex items-center justify-between p-3 border rounded-lg">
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
                      {insights.bestPostingTimes.slice(0, 3).map((time) => (
                        <div key={time.timeSlot} className="flex items-center justify-between p-3 border rounded-lg">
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

              {insights.topPerformingContentTypes.length > 0 && (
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
                      {insights.topPerformingContentTypes.map((type) => (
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
                    {insights.suggestions.slice(0, 10).map((suggestion, index) => (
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

              {insights.platformRecommendations.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Platform-Specific Recommendations</CardTitle>
                    <CardDescription>Best days and times for each platform</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="grid gap-3 md:grid-cols-2">
                      {insights.platformRecommendations.map((rec) => (
                        <div key={rec.platform} className="border rounded-lg p-4">
                          <div className="flex items-center justify-between mb-2">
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
        </TabsContent>
      </Tabs>
    </div>
  );
}