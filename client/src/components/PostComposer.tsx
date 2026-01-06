import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Calendar, Clock, Image as ImageIcon, Send, Loader2, Sparkles } from "lucide-react";
import { Linkedin, Twitter, Instagram, Facebook, Video, MessageCircle } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { AIGenerateDialog, type AIPreferences } from "@/components/AIGenerateDialog";
import { useLocation } from "wouter";

// Helper to get auth headers
async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (typeof window !== 'undefined' && window.Clerk?.session) {
    try {
      const token = await window.Clerk.session.getToken();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    } catch (error) {
      console.warn('Failed to get Clerk session token:', error);
    }
  }
  return headers;
}

interface SocialAccount {
  id: string;
  platform: "linkedin" | "twitter" | "instagram" | "facebook" | "tiktok" | "threads";
  accountName: string;
  isConnected: boolean;
  metadata?: {
    email?: string;
    profileUrl?: string;
    followers?: number;
  };
}

const platformConfig = {
  linkedin: { icon: Linkedin, name: "LinkedIn", color: "text-blue-600" },
  twitter: { icon: Twitter, name: "X", color: "text-gray-800 dark:text-gray-200" },
  instagram: { icon: Instagram, name: "Instagram", color: "text-pink-600" },
  facebook: { icon: Facebook, name: "Facebook", color: "text-blue-700" },
  tiktok: { icon: Video, name: "TikTok", color: "text-gray-900 dark:text-gray-100" },
  threads: { icon: MessageCircle, name: "Threads", color: "text-gray-800 dark:text-gray-200" },
};

export function PostComposer() {
  const [postText, setPostText] = useState("");
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [scheduledTime, setScheduledTime] = useState("");
  const [isScheduling, setIsScheduling] = useState(false);
  const [showAIDialog, setShowAIDialog] = useState(false);
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [generationStatus, setGenerationStatus] = useState<string>("");
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  
  // Fetch shared profiles (new connector/profile architecture)
  const { data: profilesData, isLoading: accountsLoading } = useQuery<{
    profiles: Array<{
      id: string;
      profileId: string;
      platform: string;
      displayName: string;
      profileType: string;
      canPost: boolean;
    }>;
  }>({ queryKey: ['/api/profiles/shared'] });

  const allAccounts = (profilesData?.profiles || []).map(p => ({
    id: p.profileId, // Use actual profile ID for posting
    platform: p.platform,
    accountName: p.displayName,
    isConnected: p.canPost,
    metadata: {}, // Empty metadata for now
  }));
  const connectedAccounts = allAccounts.filter(acc => acc.isConnected);

  const handleAccountToggle = (accountId: string) => {
    setSelectedAccountIds(prev =>
      prev.includes(accountId)
        ? prev.filter(id => id !== accountId)
        : [...prev, accountId]
    );
  };

  // Multi-platform posting mutation using new /api/posts/publish endpoint
  const publishPostMutation = useMutation({
    mutationFn: async ({ content, profileIds }: { content: string; profileIds: string[] }) => {
      const response = await apiRequest('POST', '/api/posts/publish', { 
        content, 
        profileIds 
      });
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/posts'] });
      queryClient.invalidateQueries({ queryKey: ['/api/analytics'] });
    },
    onError: (error: any) => {
      toast({ 
        variant: "destructive",
        title: "Posting Failed", 
        description: error.message || "Failed to publish post" 
      });
    }
  });

  // AI generation mutations
  const generateSinglePostMutation = useMutation({
    mutationFn: async (preferences: AIPreferences) => {
      const response = await apiRequest('POST', '/api/ai/generate-post', {
        topics: preferences.topics,
        tone: preferences.tone,
        targetAudience: preferences.targetAudience,
        additionalContext: preferences.additionalContext,
      });
      return response.json();
    },
    onSuccess: (data) => {
      if (data.status === "generated" && data.content) {
        // Handle content that may be a string (JSON) or already parsed object
        let contentObj = data.content;
        if (typeof contentObj === 'string') {
          try {
            contentObj = JSON.parse(contentObj);
          } catch (e) {
            console.error('Failed to parse content:', e);
          }
        }
        const content = contentObj?.post_text || contentObj?.text || contentObj?.content || "";
        setPostText(content);
        toast({
          title: "Post Generated!",
          description: "AI has created your post. Review and edit as needed.",
        });
        setShowAIDialog(false);
      } else if (data.status === "pending" && data.requestId) {
        toast({
          title: "Generation Started",
          description: "AI is generating your post. This may take a moment...",
        });
        setActiveRequestId(data.requestId);
      } else {
        toast({
          variant: "destructive",
          title: "Unexpected Response",
          description: data.message || "The AI generation request returned an unexpected status.",
        });
        setShowAIDialog(false);
      }
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Generation Failed",
        description: error.message || "Failed to generate post with AI",
      });
      setShowAIDialog(false);
    },
  });

  const generateBatchPostsMutation = useMutation({
    mutationFn: async (preferences: AIPreferences) => {
      const response = await apiRequest('POST', '/api/ai/generate-posts', {
        postsCount: preferences.postsCount,
        timeframe: preferences.timeframe,
        topics: preferences.topics,
        tone: preferences.tone,
        targetAudience: preferences.targetAudience,
        additionalContext: preferences.additionalContext,
      });
      return response.json();
    },
    onSuccess: (data) => {
      if (data.status === "generated" && data.posts) {
        const count = Array.isArray(data.posts) ? data.posts.length : (data.posts.count || 0);
        toast({
          title: "Posts Generated!",
          description: `AI created ${count} posts. Check your calendar to review and schedule them.`,
        });
        queryClient.invalidateQueries({ queryKey: ['/api/posts'] });
        setShowAIDialog(false);
      } else if (data.status === "pending" && data.requestId) {
        setGenerationStatus('Sending to AI...');
        toast({
          title: "Generation Started",
          description: "AI is generating your posts. This may take a moment...",
        });
        setActiveRequestId(data.requestId);
      } else {
        toast({
          variant: "destructive",
          title: "Unexpected Response",
          description: data.message || "The AI generation request returned an unexpected status.",
        });
        setShowAIDialog(false);
      }
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Generation Failed",
        description: error.message || "Failed to generate posts with AI",
      });
      setShowAIDialog(false);
    },
  });

  // Poll for content request status updates
  useEffect(() => {
    if (!activeRequestId) {
      return;
    }

    let isActive = true;
    let pollCount = 0;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const maxPolls = 60; // 60 polls * 3 seconds = 3 minutes max

    const checkStatus = async () => {
      // Check if still active before doing any work
      if (!isActive) {
        return;
      }

      // Check if we've exceeded max polls
      if (pollCount >= maxPolls) {
        toast({
          variant: "destructive",
          title: "Generation Timeout",
          description: "AI generation is taking longer than expected. Please check your Activity later.",
        });
        setActiveRequestId(null);
        setShowAIDialog(false);
        setGenerationStatus('');
        return;
      }

      pollCount++;

      try {
        const response = await fetch(`/api/ai/requests/${activeRequestId}`, {
          headers: await getAuthHeaders(),
        });

        // Check again after async operation
        if (!isActive) {
          return;
        }

        if (!response.ok) {
          throw new Error('Failed to fetch request status');
        }

        const request = await response.json();
        console.log(`[AI Poll ${pollCount}] Status:`, request.status);

        // Check again after async operation
        if (!isActive) {
          return;
        }

        // Update status message
        if (request.status === 'pending') {
          setGenerationStatus('Sending to AI...');
        } else if (request.status === 'processing') {
          setGenerationStatus('AI is generating content...');
        }

        // Handle progress updates
        if (request.progressDetail && request.status === 'processing') {
          setGenerationStatus(request.progressDetail);
        }

        // Handle completion
        if (request.status === 'completed' && request.contentData) {
          const requestType = request.requestType || 'single';
          
          if (requestType === 'single') {
            // Handle contentData that may be a string (JSON) or already parsed object
            let contentObj = request.contentData;
            if (typeof contentObj === 'string') {
              try {
                contentObj = JSON.parse(contentObj);
              } catch (e) {
                console.error('Failed to parse contentData:', e);
              }
            }
            // Support various key names: post_text, text, content
            const content = contentObj?.post_text || contentObj?.text || contentObj?.content || "";
            console.log('[AI Poll] Extracted content:', content.substring(0, 100) + '...');
            setPostText(content);
            toast({
              title: "Post Generated!",
              description: "AI has created your post. Review and edit as needed.",
            });
          } else {
            // Batch request - convert to posts or approvals via API
            setGenerationStatus('Creating posts...');
            try {
              const createRes = await apiRequest('POST', `/api/posts/create-from-request/${activeRequestId}`);
              
              // Check again after async operation
              if (!isActive) {
                return;
              }
              
              const result = await createRes.json();
              
              if (result.autoApproved) {
                toast({
                  title: "Posts Created!",
                  description: `${result.created.posts} posts have been scheduled. Check your calendar.`,
                  action: (
                    <Button 
                      size="sm" 
                      onClick={() => setLocation('/calendar')}
                      data-testid="button-view-calendar"
                    >
                      View Calendar
                    </Button>
                  ),
                });
              } else {
                toast({
                  title: "Posts Ready for Review!",
                  description: `${result.created.approvals} posts are waiting for approval. Check the Approval Queue.`,
                  action: (
                    <Button 
                      size="sm" 
                      onClick={() => setLocation('/approvals')}
                      data-testid="button-view-approvals"
                    >
                      View Queue
                    </Button>
                  ),
                });
              }
              queryClient.invalidateQueries({ queryKey: ['/api/posts'] });
              queryClient.invalidateQueries({ queryKey: ['/api/post-approvals'] });
            } catch (error) {
              console.error('Error creating posts from request:', error);
              toast({
                variant: "destructive",
                title: "Creation Failed",
                description: "Failed to create posts from AI content. Please try again.",
              });
            }
          }
          
          setShowAIDialog(false);
          setActiveRequestId(null);
          setGenerationStatus('');
          return; // Stop polling
        }

        // Handle failure
        if (request.status === 'failed') {
          const errorMessage = request.errorMessage || "The AI generation request failed. Please try again.";
          toast({
            variant: "destructive",
            title: "Generation Failed",
            description: errorMessage,
          });
          setShowAIDialog(false);
          setActiveRequestId(null);
          setGenerationStatus('');
          return; // Stop polling
        }

        // Continue polling if still pending/processing
        if (isActive && (request.status === 'pending' || request.status === 'processing')) {
          // Clear any existing timeout before scheduling new one
          if (timeoutId) {
            clearTimeout(timeoutId);
            timeoutId = null;
          }
          timeoutId = setTimeout(checkStatus, 3000);
        }
      } catch (error) {
        console.error('Error polling request status:', error);
        
        // Check if still active and haven't exceeded max retries
        if (!isActive || pollCount >= maxPolls) {
          return;
        }
        
        // Clear any existing timeout before scheduling new one
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        timeoutId = setTimeout(checkStatus, 3000);
      }
    };

    // Start polling immediately
    checkStatus();

    return () => {
      isActive = false;
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
    };
  }, [activeRequestId, toast, queryClient, setLocation]);

  const handleAIGenerate = (preferences: AIPreferences) => {
    if (preferences.type === "single") {
      generateSinglePostMutation.mutate(preferences);
    } else {
      generateBatchPostsMutation.mutate(preferences);
    }
  };

  const handlePostNow = async () => {
    if (!postText.trim()) {
      toast({ variant: "destructive", title: "Error", description: "Post content cannot be empty" });
      return;
    }
    
    if (selectedAccountIds.length === 0) {
      toast({ variant: "destructive", title: "Error", description: "Please select at least one account to post to" });
      return;
    }
    
    try {
      const result = await publishPostMutation.mutateAsync({
        content: postText.trim(),
        profileIds: selectedAccountIds
      });
      
      // Handle response
      if (result.success) {
        const successful = result.results?.filter((r: any) => r.status === 'success').length || 0;
        const failed = result.results?.length ? result.results.length - successful : 0;
        
        if (successful > 0) {
          toast({
            title: "Posts Published!",
            description: `Successfully posted to ${successful} profile${successful !== 1 ? 's' : ''}${failed > 0 ? `, ${failed} failed` : ''}.`
          });
          setPostText("");
          setSelectedAccountIds([]);
        }
        
        if (failed > 0 && successful === 0) {
          const errorMsg = result.results?.[0]?.error || "Failed to post to any profiles";
          toast({
            variant: "destructive",
            title: "All Posts Failed",
            description: errorMsg
          });
        }
      } else {
        // When success is false, show detailed error from results
        const errorMsg = result.results?.[0]?.error || result.error || "Failed to publish post";
        toast({
          variant: "destructive",
          title: "Posting Failed",
          description: errorMsg
        });
      }
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Posting Failed",
        description: error.message || "An error occurred while posting"
      });
    }
  };

  const handleSchedulePost = async () => {
    if (!postText.trim() || selectedAccountIds.length === 0 || !scheduledTime) {
      toast({
        variant: "destructive",
        title: "Missing Information",
        description: "Please fill in all fields: post content, select accounts, and set schedule time."
      });
      return;
    }

    setIsScheduling(true);
    
    try {
      // Generate client request ID for idempotency
      const clientRequestId = crypto.randomUUID();
      
      // Convert datetime-local to ISO string for JSON transport
      const scheduledForUTC = new Date(scheduledTime).toISOString();
      
      // Create scheduled post using new batch endpoint
      const response = await apiRequest("POST", "/api/posts", {
        content: postText,
        profileIds: selectedAccountIds, // Now using profileIds (one post per profile)
        scheduledFor: scheduledForUTC,
        clientRequestId,
      });

      const result = await response.json();

      setIsScheduling(false);
      
      // Show success with per-account results
      const postCount = result.posts?.length || 0;
      const totalRequested = selectedAccountIds.length;
      const failedCount = totalRequested - postCount;
      
      let description = `${postCount} post${postCount !== 1 ? 's' : ''} scheduled for ${new Date(scheduledTime).toLocaleString()}`;
      
      if (failedCount > 0) {
        description += `, ${failedCount} failed`;
        if (result.profileErrors?.length > 0) {
          const errorMsg = result.profileErrors[0].error || 'Unknown error';
          description += ` (${errorMsg})`;
        }
      }
      
      if (result.idempotent) {
        description += ' (duplicate request - returned existing posts)';
      }
      
      toast({ 
        title: postCount > 0 ? "Post Scheduled" : "Scheduling Failed",
        description,
        variant: failedCount > 0 && postCount === 0 ? "destructive" : "default"
      });
      
      // Invalidate queries to refresh UI
      queryClient.invalidateQueries({ queryKey: ['/api/posts'] });
      
      // Clear form only if at least some posts succeeded
      if (postCount > 0) {
        setPostText("");
        setSelectedAccountIds([]);
        setScheduledTime("");
      }
    } catch (error) {
      setIsScheduling(false);
      toast({
        variant: "destructive",
        title: "Scheduling Failed",
        description: error instanceof Error ? error.message : "Failed to schedule post"
      });
    }
  };

  // LinkedIn allows up to 3000 characters
  const remainingChars = 3000 - postText.length;
  const isOverLimit = remainingChars < 0;

  return (
    <Card data-testid="card-post-composer">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Send className="h-5 w-5" />
          Compose Post
        </CardTitle>
      </CardHeader>
      
      <CardContent className="space-y-4">
        {/* Post Text Area */}
        <div className="space-y-2">
          <Textarea
            placeholder="What's happening? Share your thoughts..."
            value={postText}
            onChange={(e) => setPostText(e.target.value)}
            className="min-h-[120px] resize-y"
            data-testid="textarea-post-content"
          />
          <div className="flex justify-between items-center text-sm">
            <div className="flex gap-2">
              <Button variant="outline" size="sm" data-testid="button-add-image">
                <ImageIcon className="h-4 w-4 mr-1" />
                Add Image
              </Button>
              <Button variant="outline" size="sm" data-testid="button-schedule">
                <Calendar className="h-4 w-4 mr-1" />
                Schedule
              </Button>
            </div>
            <span className={`${isOverLimit ? 'text-destructive' : 'text-muted-foreground'}`} 
                  data-testid="text-character-count">
              {remainingChars} characters remaining
            </span>
          </div>
        </div>

        {/* Account Selection */}
        <div className="space-y-2">
          <h4 className="text-sm font-medium">Post to accounts:</h4>
          {accountsLoading ? (
            <div className="flex items-center justify-center p-4 border rounded-md">
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
              Loading your accounts...
            </div>
          ) : connectedAccounts.length === 0 ? (
            <div className="p-4 border rounded-md text-center text-muted-foreground">
              No connected accounts found. Please connect some accounts first.
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {connectedAccounts.map((account) => {
                const config = platformConfig[account.platform as keyof typeof platformConfig];
                const Icon = config.icon;
                const isSelected = selectedAccountIds.includes(account.id);
                
                return (
                  <div
                    key={account.id}
                    className="flex items-center space-x-3 p-3 rounded-md border hover-elevate"
                    data-testid={`account-selector-${account.id}`}
                  >
                    <Checkbox
                      id={account.id}
                      checked={isSelected}
                      onCheckedChange={() => handleAccountToggle(account.id)}
                    />
                    <div className="flex items-center gap-2 flex-1">
                      <Icon className={`h-4 w-4 ${config.color}`} />
                      <div className="flex flex-col flex-1">
                        <label
                          htmlFor={account.id}
                          className="text-sm font-medium cursor-pointer"
                        >
                          {account.accountName}
                        </label>
                      </div>
                      <Badge variant="secondary" className="text-xs">
                        {config.name}
                      </Badge>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Scheduling Section */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4" />
            <span className="text-sm font-medium">Schedule for later</span>
          </div>
          <input
            type="datetime-local"
            value={scheduledTime}
            onChange={(e) => setScheduledTime(e.target.value)}
            className="w-full p-2 border rounded-md bg-background"
            data-testid="input-schedule-time"
          />
        </div>

        {/* AI Generate Button */}
        <div className="pt-2 border-t">
          <Button
            variant="outline"
            onClick={() => setShowAIDialog(true)}
            className="w-full"
            data-testid="button-ai-generate"
          >
            <Sparkles className="h-4 w-4 mr-2" />
            Generate with AI
          </Button>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-2 pt-4">
          <Button
            onClick={handlePostNow}
            disabled={!postText.trim() || selectedAccountIds.length === 0 || isOverLimit || publishPostMutation.isPending}
            className="flex-1"
            data-testid="button-post-now"
          >
            {publishPostMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Posting...
              </>
            ) : (
              <>
                <Send className="h-4 w-4 mr-2" />
                Post Now
              </>
            )}
          </Button>
          
          <Button
            variant="outline"
            onClick={handleSchedulePost}
            disabled={!postText.trim() || !scheduledTime || selectedAccountIds.length === 0 || isOverLimit || isScheduling}
            className="flex-1"
            data-testid="button-schedule-post"
          >
            <Calendar className="h-4 w-4 mr-2" />
            {isScheduling ? "Scheduling..." : "Schedule"}
          </Button>
        </div>

        {/* Selected Accounts Summary */}
        {selectedAccountIds.length > 0 && (
          <div className="pt-2 border-t">
            <p className="text-sm text-muted-foreground mb-2">
              Posting to {selectedAccountIds.length} account{selectedAccountIds.length !== 1 ? 's' : ''}:
            </p>
            <div className="flex flex-wrap gap-1">
              {selectedAccountIds.map((accountId) => {
                const account = allAccounts.find(acc => acc.id === accountId);
                if (!account) return null;
                const config = platformConfig[account.platform as keyof typeof platformConfig];
                return (
                  <Badge key={accountId} variant="secondary" className="text-xs">
                    {account.accountName} ({config.name})
                  </Badge>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>

      <AIGenerateDialog
        open={showAIDialog}
        onOpenChange={setShowAIDialog}
        onGenerate={handleAIGenerate}
        isGenerating={generateSinglePostMutation.isPending || generateBatchPostsMutation.isPending || !!activeRequestId}
        generationStatus={generationStatus}
      />
    </Card>
  );
}