import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Calendar, Clock, Image as ImageIcon, Send, Loader2 } from "lucide-react";
import { Linkedin, Twitter, Instagram, Facebook } from "lucide-react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface SocialAccount {
  id: string;
  platform: "linkedin" | "twitter" | "instagram" | "facebook";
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
};

export function PostComposer() {
  const [postText, setPostText] = useState("");
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [scheduledTime, setScheduledTime] = useState("");
  const [isScheduling, setIsScheduling] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  // Fetch all connected social accounts
  const { data: accountsData, isLoading: accountsLoading } = useQuery<{
    accounts: SocialAccount[];
  }>({ queryKey: ['/api/social/accounts'] });

  const allAccounts = accountsData?.accounts || [];
  const connectedAccounts = allAccounts.filter(acc => acc.isConnected);

  const handleAccountToggle = (accountId: string) => {
    setSelectedAccountIds(prev =>
      prev.includes(accountId)
        ? prev.filter(id => id !== accountId)
        : [...prev, accountId]
    );
  };

  // LinkedIn posting mutation
  const postToLinkedInMutation = useMutation({
    mutationFn: async ({ content, accountId }: { content: string; accountId: string }) => {
      const response = await apiRequest('POST', '/api/social/linkedin/post', { content, accountId });
      return response.json();
    },
    onSuccess: (data) => {
      // Don't clear form here - let handlePostNow manage it after all posts complete
      queryClient.invalidateQueries({ queryKey: ['/api/posts'] });
      queryClient.invalidateQueries({ queryKey: ['/api/analytics'] });
    },
    onError: (error: any) => {
      toast({ 
        variant: "destructive",
        title: "Posting Failed", 
        description: error.message || "Failed to publish post to LinkedIn" 
      });
    }
  });

  const handlePostNow = async () => {
    if (!postText.trim()) {
      toast({ variant: "destructive", title: "Error", description: "Post content cannot be empty" });
      return;
    }
    
    if (selectedAccountIds.length === 0) {
      toast({ variant: "destructive", title: "Error", description: "Please select at least one account to post to" });
      return;
    }
    
    // Capture content before posting to prevent clearing during loop
    const contentToPost = postText.trim();
    
    // Get selected accounts
    const selectedAccounts = allAccounts.filter(acc => selectedAccountIds.includes(acc.id));
    const linkedinAccounts = selectedAccounts.filter(acc => acc.platform === "linkedin");
    const otherAccounts = selectedAccounts.filter(acc => acc.platform !== "linkedin");
    
    // Post to LinkedIn accounts with better error handling
    const postResults = await Promise.allSettled(
      linkedinAccounts.map(account => 
        postToLinkedInMutation.mutateAsync({
          content: contentToPost,
          accountId: account.id
        }).then(() => ({ account, success: true }))
          .catch(error => ({ account, success: false, error }))
      )
    );
    
    // Process results and show detailed feedback
    const successful = postResults.filter(r => r.status === 'fulfilled' && r.value.success).length;
    const failed = postResults.filter(r => r.status === 'fulfilled' && !r.value.success).length;
    
    if (successful > 0) {
      toast({
        title: "Posts Published!",
        description: `Successfully posted to ${successful} LinkedIn account${successful !== 1 ? 's' : ''}${failed > 0 ? `, ${failed} failed` : ''}.`
      });
      // Only clear the form after all posts are processed
      setPostText("");
      setSelectedAccountIds([]);
    }
    
    if (failed > 0) {
      toast({
        variant: "destructive",
        title: "Some Posts Failed",
        description: `${failed} account${failed !== 1 ? 's' : ''} failed to post. Please try again.`
      });
    }
    
    // Show message for other platforms
    if (otherAccounts.length > 0) {
      const otherPlatforms = Array.from(new Set(otherAccounts.map(acc => acc.platform)));
      toast({ 
        title: "Coming Soon", 
        description: `${otherPlatforms.join(", ")} integration will be available soon` 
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
      // Detect user timezone
      const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      
      // Generate client request ID for idempotency
      const clientRequestId = crypto.getRandomValues(new Uint8Array(8))
        .reduce((str, byte) => str + byte.toString(16).padStart(2, '0'), '');
      
      // Convert datetime-local to UTC
      const scheduledForUTC = new Date(scheduledTime).toISOString();
      
      // Create scheduled post
      const response = await fetch("/api/posts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          content: postText,
          platforms: selectedAccountIds.map(id => {
            const account = allAccounts.find((acc: any) => acc.id === id);
            return account?.platform || "linkedin";
          }),
          socialAccountIds: selectedAccountIds,
          scheduledFor: scheduledForUTC,
          userTimezone,
          clientRequestId,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to schedule post");
      }

      setIsScheduling(false);
      toast({ 
        title: "Post Scheduled", 
        description: `Post scheduled for ${new Date(scheduledTime).toLocaleString()} to ${selectedAccountIds.length} account${selectedAccountIds.length !== 1 ? 's' : ''}` 
      });
      
      // Clear form
      setPostText("");
      setSelectedAccountIds([]);
      setScheduledTime("");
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
            className="min-h-[120px] resize-none"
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
                const config = platformConfig[account.platform];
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
                        {account.metadata?.email && (
                          <span className="text-xs text-muted-foreground">
                            {account.metadata.email}
                          </span>
                        )}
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

        {/* Action Buttons */}
        <div className="flex gap-2 pt-4">
          <Button
            onClick={handlePostNow}
            disabled={!postText.trim() || selectedAccountIds.length === 0 || isOverLimit || postToLinkedInMutation.isPending}
            className="flex-1"
            data-testid="button-post-now"
          >
            {postToLinkedInMutation.isPending ? (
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
                const config = platformConfig[account.platform];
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
    </Card>
  );
}