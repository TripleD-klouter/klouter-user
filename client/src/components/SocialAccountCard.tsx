import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Linkedin, Twitter, Instagram, Facebook, CheckCircle, XCircle, AlertCircle, Video, MessageCircle } from "lucide-react";
import { useState } from "react";

interface SocialAccountCardProps {
  platform: "linkedin" | "twitter" | "instagram" | "facebook" | "tiktok" | "threads";
  accountName?: string;
  followers?: number;
  isConnected: boolean;
  isPrimary?: boolean;
  hasErrors?: boolean;
  tier: "basic" | "premium" | "enterprise";
}

const platformConfig = {
  linkedin: {
    icon: Linkedin,
    name: "LinkedIn",
    color: "text-blue-600 dark:text-blue-400",
    bgColor: "bg-blue-50 dark:bg-blue-950",
  },
  twitter: {
    icon: Twitter,
    name: "X (Twitter)",
    color: "text-gray-800 dark:text-gray-200",
    bgColor: "bg-gray-50 dark:bg-gray-950",
  },
  instagram: {
    icon: Instagram,
    name: "Instagram",
    color: "text-pink-600 dark:text-pink-400",
    bgColor: "bg-pink-50 dark:bg-pink-950",
  },
  facebook: {
    icon: Facebook,
    name: "Facebook",
    color: "text-blue-700 dark:text-blue-300",
    bgColor: "bg-blue-50 dark:bg-blue-950",
  },
  tiktok: {
    icon: Video,
    name: "TikTok",
    color: "text-gray-900 dark:text-gray-100",
    bgColor: "bg-gray-50 dark:bg-gray-950",
  },
  threads: {
    icon: MessageCircle,
    name: "Threads",
    color: "text-gray-800 dark:text-gray-200",
    bgColor: "bg-gray-50 dark:bg-gray-950",
  },
};

export function SocialAccountCard({ 
  platform, 
  accountName, 
  followers, 
  isConnected, 
  isPrimary = false,
  hasErrors = false,
  tier 
}: SocialAccountCardProps) {
  const [connecting, setConnecting] = useState(false);
  const config = platformConfig[platform];
  const Icon = config.icon;

  const handleConnect = () => {
    if (platform === 'linkedin') {
      // REAL LinkedIn OAuth integration
      window.location.href = '/api/auth/linkedin';
    } else {
      // TODO: Implement other platforms (Twitter, Instagram, Facebook)
      console.log(`${platform} integration coming soon...`);
      // For now, show a message that this platform is coming soon
      setTimeout(() => {
        console.log(`${platform} integration will be available soon`);
      }, 1000);
    }
  };

  const handleDisconnect = () => {
    console.log(`Disconnecting ${platform} account: ${accountName}`);
  };

  const StatusIcon = hasErrors ? XCircle : isConnected ? CheckCircle : AlertCircle;
  const statusColor = hasErrors ? "text-destructive" : isConnected ? "text-green-500" : "text-yellow-500";

  return (
    <Card className="hover-elevate" data-testid={`card-social-account-${platform}`}>
      <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0 pb-2">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-md ${config.bgColor}`}>
            <Icon className={`h-4 w-4 ${config.color}`} />
          </div>
          <div>
            <CardTitle className="text-sm font-medium">{config.name}</CardTitle>
            {accountName && (
              <p className="text-xs text-muted-foreground" data-testid={`text-account-name-${platform}`}>
                {accountName}
              </p>
            )}
          </div>
        </div>
        
        <div className="flex items-center gap-2">
          {isPrimary && (
            <Badge variant="secondary" className="text-xs">
              Primary
            </Badge>
          )}
          <StatusIcon className={`h-4 w-4 ${statusColor}`} />
        </div>
      </CardHeader>
      
      <CardContent>
        <div className="flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            {isConnected && followers && (
              <span data-testid={`text-followers-${platform}`}>
                {followers.toLocaleString()} followers
              </span>
            )}
            {!isConnected && (
              <span>Not connected</span>
            )}
            {hasErrors && (
              <span className="text-destructive">Connection error</span>
            )}
          </div>
          
          <div className="flex gap-2">
            {!isConnected ? (
              <Button
                size="sm"
                onClick={handleConnect}
                disabled={connecting}
                data-testid={`button-connect-${platform}`}
              >
                {connecting ? "Connecting..." : "Connect"}
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleDisconnect}
                  data-testid={`button-disconnect-${platform}`}
                >
                  Disconnect
                </Button>
                {tier !== "basic" && (
                  <Button
                    size="sm"
                    onClick={() => console.log(`Add another ${platform} account`)}
                    data-testid={`button-add-more-${platform}`}
                  >
                    Add More
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}