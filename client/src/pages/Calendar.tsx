import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Calendar as CalendarIcon, Clock, Plus, Loader2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";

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

export default function Calendar() {
  // Fetch calendar statistics
  const { data: stats, isLoading: statsLoading } = useQuery<CalendarStats>({
    queryKey: ["/api/calendar/stats"],
  });

  // Fetch upcoming posts
  const { data: upcomingData, isLoading: upcomingLoading } = useQuery<{ upcoming: UpcomingPost[] }>({
    queryKey: ["/api/calendar/upcoming"],
  });

  const isLoading = statsLoading || upcomingLoading;
  const upcoming = upcomingData?.upcoming || [];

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
          <Button data-testid="button-schedule-post">
            <Plus className="mr-2 h-4 w-4" />
            Schedule Post
          </Button>
        </div>
      </div>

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

      <div className="grid gap-4 grid-cols-1 md:grid-cols-7">
        <Card className="col-span-full">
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
      </div>
    </div>
  );
}