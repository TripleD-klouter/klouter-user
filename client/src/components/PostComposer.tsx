import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Calendar, Clock, Image as ImageIcon, Send } from "lucide-react";
import { Linkedin, Twitter, Instagram, Facebook } from "lucide-react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface PostComposerProps {
  connectedAccounts: Array<{
    platform: "linkedin" | "twitter" | "instagram" | "facebook";
    accountName: string;
    isConnected: boolean;
  }>;
}

const platformConfig = {
  linkedin: { icon: Linkedin, name: "LinkedIn", color: "text-blue-600" },
  twitter: { icon: Twitter, name: "X", color: "text-gray-800 dark:text-gray-200" },
  instagram: { icon: Instagram, name: "Instagram", color: "text-pink-600" },
  facebook: { icon: Facebook, name: "Facebook", color: "text-blue-700" },
};

export function PostComposer({ connectedAccounts }: PostComposerProps) {
  const [postText, setPostText] = useState("");
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>(
    connectedAccounts.filter(acc => acc.isConnected).map(acc => acc.platform)
  );
  const [scheduledTime, setScheduledTime] = useState("");
  const [isScheduling, setIsScheduling] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  // Fetch connected social accounts with account IDs
  const { data: socialAccountsData } = useQuery<{
    accounts: Array<{
      id: string;
      platform: "linkedin" | "twitter" | "instagram" | "facebook";
      accountName: string;
      isConnected: boolean;
    }>;
  }>({ queryKey: ['/api/social/accounts'] });

  const handleAccountToggle = (platform: string) => {
    setSelectedAccounts(prev =>
      prev.includes(platform)
        ? prev.filter(p => p !== platform)
        : [...prev, platform]
    );
    console.log(`Toggled ${platform} account selection`);
  };

  // LinkedIn posting mutation
  const postToLinkedInMutation = useMutation({
    mutationFn: async ({ content, accountId }: { content: string; accountId: string }) => {
      const response = await apiRequest('POST', '/api/social/linkedin/post', { content, accountId });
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
    
    // Get LinkedIn accounts that are selected and connected
    const linkedinAccounts = socialAccountsData?.accounts?.filter(
      acc => acc.platform === "linkedin" && acc.isConnected && selectedAccounts.includes("linkedin")
    ) || [];
    
    if (linkedinAccounts.length === 0 && selectedAccounts.includes("linkedin")) {
      toast({ variant: "destructive", title: "Error", description: "No connected LinkedIn accounts found" });
      return;
    }
    
    // For now, post to the first LinkedIn account (later we can support multiple)
    if (selectedAccounts.includes("linkedin") && linkedinAccounts.length > 0) {
      await postToLinkedInMutation.mutateAsync({
        content: postText,
        accountId: linkedinAccounts[0].id
      });
    }
    
    // TODO: Implement other platforms (Twitter, Instagram, Facebook)
    const otherPlatforms = selectedAccounts.filter(p => p !== "linkedin");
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
        <div className="space-y-2">
          <h4 className="text-sm font-medium">Post to:</h4>
          <div className="grid grid-cols-2 gap-2">
            {connectedAccounts.map((account) => {
              const config = platformConfig[account.platform];
              const Icon = config.icon;
              const isSelected = selectedAccounts.includes(account.platform);
              
              return (
                <div
                  key={account.platform}
                  className="flex items-center space-x-2 p-2 rounded-md border hover-elevate"
                  data-testid={`account-selector-${account.platform}`}
                >
                  <Checkbox
                    id={account.platform}
                    checked={isSelected}
                    onCheckedChange={() => handleAccountToggle(account.platform)}
                    disabled={!account.isConnected}
                  />
                  <div className="flex items-center gap-2">
                    <Icon className={`h-4 w-4 ${config.color}`} />
                    <label
                      htmlFor={account.platform}
                      className="text-sm font-medium cursor-pointer flex-1"
                    >
                      {config.name}
                    </label>
                    {!account.isConnected && (
                      <Badge variant="outline" className="text-xs">
                        Disconnected
                      </Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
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
            disabled={!postText.trim() || selectedAccounts.length === 0 || isOverLimit}
            className="flex-1"
            data-testid="button-post-now"
          >
            <Send className="h-4 w-4 mr-2" />
            Post Now
          </Button>
          
          <Button
            variant="outline"
            onClick={handleSchedulePost}
            disabled={!postText.trim() || !scheduledTime || selectedAccounts.length === 0 || isOverLimit || isScheduling}
            className="flex-1"
            data-testid="button-schedule-post"
          >
            <Calendar className="h-4 w-4 mr-2" />
            {isScheduling ? "Scheduling..." : "Schedule"}
          </Button>
        </div>

        {/* Selected Accounts Summary */}
        {selectedAccounts.length > 0 && (
          <div className="pt-2 border-t">
            <p className="text-sm text-muted-foreground mb-2">
              Posting to {selectedAccounts.length} account{selectedAccounts.length !== 1 ? 's' : ''}:
            </p>
            <div className="flex flex-wrap gap-1">
              {selectedAccounts.map((platform) => {
                const config = platformConfig[platform as keyof typeof platformConfig];
                return (
                  <Badge key={platform} variant="secondary" className="text-xs">
                    {config.name}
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