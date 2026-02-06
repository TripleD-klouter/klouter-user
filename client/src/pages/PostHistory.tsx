import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  TrendingUp, 
  TrendingDown, 
  Calendar, 
  User, 
  Search,
  BarChart3,
  Sparkles,
  Filter,
  Loader2,
  ChevronLeft,
  ChevronRight
} from "lucide-react";
import { useState, useEffect } from "react";
import { formatDistanceToNow } from "date-fns";
import { useUser } from "@clerk/clerk-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PostDetailModal } from "@/components/PostDetailModal";
import { IndustryInsights } from "@/components/IndustryInsights";
import type { Post as PostType } from "@shared/schema";
import { useToast } from "@/hooks/use-toast";

interface Post {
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
  posts: Post[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export default function PostHistory() {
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

  const handlePostClick = (post: Post) => {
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
      <div className="container mx-auto p-6">
        <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
          <div>
            <Skeleton className="h-9 w-48 mb-2" />
            <Skeleton className="h-5 w-72" />
          </div>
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
    <div className="container mx-auto p-6">
      <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
        <div>
          <h1 className="text-3xl font-bold" data-testid="heading-post-history">Post History</h1>
          <p className="text-muted-foreground">View all your posts and their performance</p>
        </div>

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
                      <Calendar className="h-4 w-4" />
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
