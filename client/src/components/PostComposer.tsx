import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar, Clock, Image as ImageIcon, Send } from "lucide-react";
import { Linkedin, Twitter, Instagram, Facebook } from "lucide-react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface PostComposerProps {
  // No props needed - component fetches its own data
}

const platformConfig = {
  linkedin: { icon: Linkedin, name: "LinkedIn", color: "text-blue-600" },
  twitter: { icon: Twitter, name: "X", color: "text-gray-800 dark:text-gray-200" },
  instagram: { icon: Instagram, name: "Instagram", color: "text-pink-600" },
  facebook: { icon: Facebook, name: "Facebook", color: "text-blue-700" },
};

export function PostComposer({}: PostComposerProps) {
  const [postText, setPostText] = useState("");
  // Selected accounts with audience settings - using correct ID structure
  const [selectedAccounts, setSelectedAccounts] = useState<Record<string, { socialAccountId: string; platformAccountId: string; audience: string }[]>>({});
  const [audienceSettings, setAudienceSettings] = useState<Record<string, string>>({});
  const [scheduledTime, setScheduledTime] = useState("");
  const [isScheduling, setIsScheduling] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  // Fetch all connected social accounts
  const { data: socialAccountsData, isLoading: isLoadingAccounts } = useQuery<{
    accounts: Array<{
      id: string;
      platform: "linkedin" | "twitter" | "instagram" | "facebook";
      accountName: string;
      accountId: string;
      isConnected: boolean;
      metadata?: { email?: string; name?: string; profileUrl?: string; followers?: number };
    }>;
  }>({ queryKey: ['/api/social/accounts'] });

  // Toggle account selection (individual accounts, not platforms)
  const handleAccountToggle = (socialAccountId: string, platformAccountId: string, platform: string) => {
    setSelectedAccounts(prev => {
      const platformAccounts = prev[platform] || [];
      const isSelected = platformAccounts.some(acc => acc.socialAccountId === socialAccountId);
      
      if (isSelected) {
        // Remove account
        return {
          ...prev,
          [platform]: platformAccounts.filter(acc => acc.socialAccountId !== socialAccountId)
        };
      } else {
        // Add account with default audience
        const defaultAudience = getDefaultAudience(platform);
        return {
          ...prev,
          [platform]: [...platformAccounts, { socialAccountId, platformAccountId, audience: defaultAudience }]
        };
      }
    });
  };
  
  // Update audience setting for specific account
  const handleAudienceChange = (socialAccountId: string, platform: string, audience: string) => {
    setSelectedAccounts(prev => {
      const platformAccounts = prev[platform] || [];
      return {
        ...prev,
        [platform]: platformAccounts.map(acc => 
          acc.socialAccountId === socialAccountId ? { ...acc, audience } : acc
        )
      };
    });
  };
  
  // Get default audience based on platform
  const getDefaultAudience = (platform: string): string => {
    switch (platform) {
      case 'linkedin': return 'public';
      case 'twitter': return 'public';
      case 'instagram': return 'public';
      case 'facebook': return 'public';
      default: return 'public';
    }
  };
  
  // Get audience options for platform
  const getAudienceOptions = (platform: string): { value: string; label: string }[] => {
    switch (platform) {
      case 'linkedin': 
        return [
          { value: 'public', label: 'Public' },
          { value: 'connections', label: 'Connections only' }
        ];
      case 'facebook':
        return [
          { value: 'public', label: 'Public' },
          { value: 'private', label: 'Friends only' }
        ];
      case 'twitter':
        return [
          { value: 'public', label: 'Public' },
          { value: 'followers', label: 'Followers can reply' }
        ];
      case 'instagram':
        return [
          { value: 'public', label: 'Public' },
          { value: 'private', label: 'Private account' }
        ];
      default:
        return [{ value: 'public', label: 'Public' }];
    }
  };

  // LinkedIn posting mutation
  const postToLinkedInMutation = useMutation({
    mutationFn: async ({ content, accountId, platformAccountId, audience }: { content: string; accountId: string; platformAccountId: string; audience: string }) => {
      const response = await apiRequest('POST', '/api/social/linkedin/post', { content, accountId, platformAccountId, audience });
      return response.json();
    },
    onSuccess: (data) => {
      toast({ title: "Success!", description: "Post published to LinkedIn successfully" });
      queryClient.invalidateQueries({ queryKey: ['/api/posts'] });
      queryClient.invalidateQueries({ queryKey: ['/api/analytics'] });
      setPostText(""); // Clear form on success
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
    
    // Get all selected accounts
    const allSelectedAccounts = Object.entries(selectedAccounts).flatMap(([platform, accounts]) => 
      accounts.map(acc => ({ ...acc, platform }))
    );
    
    if (allSelectedAccounts.length === 0) {
      toast({ variant: "destructive", title: "Error", description: "Please select at least one account" });
      return;
    }
    
    // Post to LinkedIn accounts
    const linkedinAccounts = selectedAccounts.linkedin || [];
    for (const account of linkedinAccounts) {
      try {
        await postToLinkedInMutation.mutateAsync({
          content: postText,
          accountId: account.socialAccountId, // Database ID for authentication
          platformAccountId: account.platformAccountId, // LinkedIn person ID for API
          audience: account.audience
        });
      } catch (error) {
        console.error(`Failed to post to LinkedIn account ${account.platformAccountId}:`, error);
      }
    }
    
    // TODO: Implement other platforms
    const otherPlatforms = Object.keys(selectedAccounts).filter(p => p !== "linkedin" && selectedAccounts[p].length > 0);
    if (otherPlatforms.length > 0) {
      toast({ 
        title: "Coming Soon", 
        description: `${otherPlatforms.join(", ")} integration will be available soon` 
      });
    }
  };

  const handleSchedulePost = () => {
    setIsScheduling(true);
    console.log("Scheduling post for:", scheduledTime);
    console.log("Selected accounts:", selectedAccounts);
    console.log("Post content:", postText);
    
    setTimeout(() => {
      setIsScheduling(false);
      console.log("Post scheduled successfully");
    }, 1500);
  };

  const remainingChars = 280 - postText.length;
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
        <div className="space-y-4">
          <h4 className="text-sm font-medium">Select accounts to post to:</h4>
          
          {isLoadingAccounts ? (
            <div className="text-sm text-muted-foreground">Loading accounts...</div>
          ) : !socialAccountsData?.accounts ? (
            <div className="text-sm text-muted-foreground">Unable to load accounts</div>
          ) : (
            <div className="space-y-6">
              {Object.entries(
                (socialAccountsData.accounts).reduce((acc, account) => {
                  if (!acc[account.platform]) acc[account.platform] = [];
                  acc[account.platform].push(account);
                  return acc;
                }, {} as Record<string, NonNullable<typeof socialAccountsData>['accounts']>)
              ).map(([platform, accounts]) => {
                const config = platformConfig[platform as keyof typeof platformConfig];
                const Icon = config?.icon;
                const selectedForPlatform = selectedAccounts[platform] || [];
                
                if (!accounts.length) return null;
                
                return (
                  <div key={platform} className="space-y-3">
                    <div className="flex items-center gap-2">
                      {Icon && <Icon className={`h-4 w-4 ${config.color}`} />}
                      <h5 className="text-sm font-medium">{config?.name || platform}</h5>
                      <Badge variant="outline" className="text-xs">
                        {accounts.length} account{accounts.length !== 1 ? 's' : ''}
                      </Badge>
                    </div>
                    
                    <div className="space-y-2 pl-6">
                      {accounts.map((account) => {
                        const isSelected = selectedForPlatform.some(sel => sel.socialAccountId === account.id);
                        const selectedAccount = selectedForPlatform.find(sel => sel.socialAccountId === account.id);
                        const audienceOptions = getAudienceOptions(platform);
                        
                        return (
                          <div key={account.id} className="space-y-2">
                            <div className="flex items-center space-x-3 p-3 rounded-md border hover-elevate">
                              <Checkbox
                                id={account.id}
                                checked={isSelected}
                                onCheckedChange={() => handleAccountToggle(account.id, account.accountId, platform)}
                                disabled={!account.isConnected}
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <label
                                    htmlFor={account.id}
                                    className="text-sm font-medium cursor-pointer truncate"
                                  >
                                    {account.accountName}
                                  </label>
                                  {!account.isConnected && (
                                    <Badge variant="outline" className="text-xs">
                                      Disconnected
                                    </Badge>
                                  )}
                                </div>
                                {account.metadata?.email && (
                                  <div className="text-xs text-muted-foreground truncate">
                                    {account.metadata.email}
                                  </div>
                                )}
                                {account.metadata?.followers && (
                                  <div className="text-xs text-muted-foreground">
                                    {account.metadata.followers.toLocaleString()} followers
                                  </div>
                                )}
                              </div>
                            </div>
                            
                            {/* Audience Controls */}
                            {isSelected && audienceOptions.length > 1 && (
                              <div className="pl-8 space-y-1">
                                <label className="text-xs font-medium text-muted-foreground">
                                  Audience:
                                </label>
                                <div className="flex gap-1">
                                  {audienceOptions.map((option) => (
                                    <Button
                                      key={option.value}
                                      variant={selectedAccount?.audience === option.value ? "default" : "outline"}
                                      size="sm"
                                      className="text-xs h-7"
                                      onClick={() => handleAudienceChange(account.id, platform, option.value)}
                                      data-testid={`audience-${account.id}-${option.value}`}
                                    >
                                      {option.label}
                                    </Button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              
              {/* No accounts message */}
              {(!socialAccountsData?.accounts || socialAccountsData.accounts.length === 0) && (
                <div className="text-sm text-muted-foreground text-center p-6 border rounded-md">
                  No social media accounts connected yet.
                  <br />
                  <a href="/social-accounts" className="text-primary hover:underline">
                    Connect your first account →
                  </a>
                </div>
              )}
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
            disabled={!postText.trim() || Object.values(selectedAccounts).every(arr => arr.length === 0) || isOverLimit}
            className="flex-1"
            data-testid="button-post-now"
          >
            <Send className="h-4 w-4 mr-2" />
            Post Now
          </Button>
          
          <Button
            variant="outline"
            onClick={handleSchedulePost}
            disabled={!postText.trim() || !scheduledTime || Object.values(selectedAccounts).every(arr => arr.length === 0) || isOverLimit || isScheduling}
            className="flex-1"
            data-testid="button-schedule-post"
          >
            <Calendar className="h-4 w-4 mr-2" />
            {isScheduling ? "Scheduling..." : "Schedule"}
          </Button>
        </div>

        {/* Selected Accounts Summary */}
        {Object.values(selectedAccounts).some(arr => arr.length > 0) && (
          <div className="pt-2 border-t">
            <p className="text-sm text-muted-foreground mb-2">
              Will post to {Object.entries(selectedAccounts).map(([platform, accounts]) => 
                accounts.length > 0 ? `${accounts.length} ${platformConfig[platform as keyof typeof platformConfig]?.name || platform} account${accounts.length !== 1 ? 's' : ''}` : null
              ).filter(Boolean).join(", ")}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}