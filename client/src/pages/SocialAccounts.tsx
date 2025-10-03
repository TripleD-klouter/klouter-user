import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Linkedin, Twitter, Instagram, Facebook, Plus, ExternalLink, AlertCircle, Video, MessageCircle } from "lucide-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useParams } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { useEffect } from "react";

const platformConfig = {
  linkedin: {
    icon: Linkedin,
    name: "LinkedIn",
    color: "text-blue-600",
    description: "Professional networking and business content",
    available: true,
    authUrl: "/api/connectors/linkedin/auth"
  },
  twitter: {
    icon: Twitter,
    name: "X (Twitter)",
    color: "text-gray-800 dark:text-gray-200",
    description: "Real-time updates and conversations",
    available: false,
    authUrl: "/api/connectors/twitter/auth"
  },
  instagram: {
    icon: Instagram,
    name: "Instagram",
    color: "text-pink-600",
    description: "Visual content and stories (via Facebook)",
    available: true,
    authUrl: "/api/connectors/facebook/auth"
  },
  facebook: {
    icon: Facebook,
    name: "Facebook",
    color: "text-blue-700",
    description: "Social networking and community engagement",
    available: true,
    authUrl: "/api/connectors/facebook/auth"
  },
  tiktok: {
    icon: Video,
    name: "TikTok",
    color: "text-gray-900 dark:text-gray-100",
    description: "Short-form video content and viral trends",
    available: false,
    authUrl: ""
  },
  threads: {
    icon: MessageCircle,
    name: "Threads",
    color: "text-gray-800 dark:text-gray-200",
    description: "Text-based conversations and community",
    available: false,
    authUrl: ""
  }
};

export default function SocialAccounts() {
  const params = useParams<{ platform: string }>();
  const platform = params.platform as keyof typeof platformConfig;
  const { toast } = useToast();
  
  const config = platform && platformConfig[platform] ? platformConfig[platform] : null;

  // Fetch accounts for this platform using platform-specific endpoint
  const { data: accountsData, isLoading } = useQuery<{accounts: any[]}>({
    queryKey: ['/api/social/accounts', platform],
    queryFn: async () => {
      const token = await window.Clerk?.session?.getToken();
      const response = await fetch(`/api/social/accounts/${platform}`, {
        credentials: 'include',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (!response.ok) {
        throw new Error('Failed to fetch accounts');
      }
      return response.json();
    },
    enabled: !!config?.available
  });

  const accounts = accountsData?.accounts || [];

  // Mutation to remove account
  const removeAccountMutation = useMutation({
    mutationFn: async (accountId: string) => {
      const token = await window.Clerk?.session?.getToken();
      const response = await fetch(`/api/social/accounts/${accountId}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (!response.ok) {
        throw new Error('Failed to remove account');
      }
      return response.json();
    },
    onSuccess: () => {
      // Invalidate queries to refresh the UI
      queryClient.invalidateQueries({ queryKey: ['/api/social/accounts'] });
      queryClient.invalidateQueries({ queryKey: ['/api/social/accounts', platform] });
      queryClient.invalidateQueries({ queryKey: ['/api/dashboard/stats'] });
      
      toast({
        title: "Account Removed",
        description: "The account has been successfully removed from your workspace.",
      });
    },
    onError: () => {
      toast({
        title: "Removal Failed",
        description: "Failed to remove the account. Please try again.",
        variant: "destructive",
      });
    }
  });

  // Mutation to get auth URL and redirect
  const connectAccountMutation = useMutation({
    mutationFn: async () => {
      if (!config) {
        throw new Error('Platform not found');
      }
      
      // Make authenticated API call to get auth URL
      const token = await window.Clerk?.session?.getToken();
      const authEndpoint = config.authUrl;
      
      if (!authEndpoint) {
        throw new Error('Auth endpoint not configured');
      }
      
      const response = await fetch(authEndpoint, {
        credentials: 'include',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Failed to get ${config.name} auth URL`);
      }
      
      const data = await response.json();
      return data.authUrl;
    },
    onSuccess: (authUrl: string) => {
      if (!config) return;
      toast({
        title: "Redirecting to " + config.name,
        description: `You'll be redirected to ${config.name} to authorize your account.`,
      });
      // Redirect to OAuth provider
      window.location.href = authUrl;
    },
    onError: () => {
      if (!config) return;
      toast({
        title: "Connection Failed",
        description: `Failed to initiate ${config.name} connection. Please try again.`,
        variant: "destructive",
      });
    }
  });
  
  // Handle OAuth success redirect and invalidate cache
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('linkedin_connected') === 'true') {
      // Remove the parameter from URL
      window.history.replaceState({}, document.title, window.location.pathname);
      
      // Invalidate both query variants to refresh cached data
      queryClient.invalidateQueries({ queryKey: ['/api/social/accounts'] });
      queryClient.invalidateQueries({ queryKey: ['/api/social/accounts', platform] });
      queryClient.invalidateQueries({ queryKey: ['/api/dashboard/stats'] });
      
      // Show success toast
      toast({
        title: "LinkedIn Connected!",
        description: "Your LinkedIn account has been successfully connected.",
      });
    }
  }, [platform, toast]);
  
  if (!platform || !config) {
    return (
      <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
        <div className="text-center">
          <h2 className="text-2xl font-bold">Platform Not Found</h2>
          <p className="text-muted-foreground">The requested social platform was not found.</p>
        </div>
      </div>
    );
  }

  const IconComponent = config.icon;

  const handleConnectAccount = () => {
    if (config.authUrl) {
      connectAccountMutation.mutate();
    }
  };

  return (
    <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
      <div className="flex items-center justify-between space-y-2">
        <div>
          <h2 className="text-3xl font-bold tracking-tight flex items-center gap-3">
            <IconComponent className={`h-8 w-8 ${config.color}`} />
            {config.name} Accounts
          </h2>
          <p className="text-muted-foreground">
            {config.description}
          </p>
        </div>
        {config.available && (
          <div className="flex items-center space-x-2">
            <Button 
              onClick={handleConnectAccount}
              data-testid={`button-add-${platform}-account`}
            >
              <Plus className="mr-2 h-4 w-4" />
              Add {config.name} Account
            </Button>
          </div>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Connected Accounts</CardTitle>
            <IconComponent className={`h-4 w-4 ${config.color}`} />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{accounts.length}</div>
            <p className="text-xs text-muted-foreground">
              {accounts.length === 1 ? `${config.name} profile connected` : `${config.name} profiles connected`}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Status</CardTitle>
            <Badge variant={config.available ? "default" : "secondary"}>
              {config.available ? "Available" : "Coming Soon"}
            </Badge>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {config.available ? accounts.filter((acc: any) => acc.isConnected).length : "N/A"}
            </div>
            <p className="text-xs text-muted-foreground">
              {config.available ? "Active connections" : "Not yet supported"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Integration</CardTitle>
            <IconComponent className={`h-4 w-4 ${config.color}`} />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {config.available ? "Ready" : "Pending"}
            </div>
            <p className="text-xs text-muted-foreground">
              Platform integration status
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Features</CardTitle>
            <IconComponent className={`h-4 w-4 ${config.color}`} />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {config.available ? "Full" : "None"}
            </div>
            <p className="text-xs text-muted-foreground">
              Available functionality
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4">
        {config.available ? (
          <Card>
            <CardHeader>
              <CardTitle>Your {config.name} Accounts</CardTitle>
              <CardDescription>
                Manage your connected {config.name} profiles and permissions
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex items-center justify-center py-8">
                  <div className="animate-pulse">Loading accounts...</div>
                </div>
              ) : accounts.length > 0 ? (
                <div className="space-y-4">
                  {accounts.map((account: any) => (
                    <div 
                      key={account.id} 
                      className="flex items-center justify-between p-4 border rounded-lg hover-elevate"
                      data-testid={`${platform}-account-${account.id}`}
                    >
                      <div className="flex items-center space-x-4">
                        <IconComponent className={`h-8 w-8 ${config.color}`} />
                        <div>
                          <h4 className="text-sm font-medium">{account.accountName}</h4>
                          <p className="text-sm text-muted-foreground">{account.accountId || 'Account'}</p>
                          {account.metadata?.email && (
                            <p className="text-xs text-muted-foreground">{account.metadata.email}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Badge variant={account.isConnected ? "default" : "destructive"}>
                          {account.isConnected ? "Connected" : "Disconnected"}
                        </Badge>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => window.open(`https://${platform}.com/`, '_blank')}
                          data-testid={`button-view-profile-${account.id}`}
                        >
                          <ExternalLink className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-destructive hover:text-destructive"
                          disabled={removeAccountMutation.isPending}
                          onClick={() => {
                            if (confirm(`Remove "${account.accountName}" from your workspace?`)) {
                              removeAccountMutation.mutate(account.id);
                            }
                          }}
                          data-testid={`button-remove-${account.id}`}
                        >
                          {removeAccountMutation.isPending ? 'Removing...' : 'Remove'}
                        </Button>
                      </div>
                    </div>
                  ))}
                  
                  {/* Add Another Account Button - Always Show for Unlimited Accounts */}
                  <div className="border-2 border-dashed border-muted-foreground/25 rounded-lg p-6 text-center hover-elevate">
                    <IconComponent className={`mx-auto h-8 w-8 ${config.color} mb-2 opacity-50`} />
                    <h4 className="text-sm font-medium mb-2">Add Another {config.name} Account</h4>
                    <p className="text-xs text-muted-foreground mb-4">
                      Connect unlimited {config.name} accounts to your workspace
                    </p>
                    <Button 
                      onClick={handleConnectAccount}
                      disabled={connectAccountMutation.isPending}
                      size="sm"
                      data-testid={`button-add-another-${platform}`}
                    >
                      <Plus className="mr-2 h-4 w-4" />
                      {connectAccountMutation.isPending ? 'Connecting...' : 'Add Account'}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <IconComponent className={`mx-auto h-12 w-12 ${config.color} mb-4`} />
                  <h3 className="text-lg font-medium mb-2">No {config.name} Accounts Connected</h3>
                  <p className="text-sm mb-4">
                    Connect your {config.name} profile to start posting and managing your content.
                  </p>
                  <Button 
                    onClick={handleConnectAccount}
                    data-testid={`button-connect-first-${platform}`}
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    Connect Your {config.name} Profile
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertCircle className="h-5 w-5 text-orange-600" />
                {config.name} Integration Coming Soon
              </CardTitle>
              <CardDescription>
                We're working on bringing {config.name} integration to the platform
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-center py-8 text-muted-foreground">
                <IconComponent className={`mx-auto h-12 w-12 ${config.color} mb-4`} />
                <h3 className="text-lg font-medium mb-2">{config.name} Integration In Development</h3>
                <p className="text-sm mb-4">
                  Stay tuned for updates on {config.name} integration. We'll notify you when it's ready!
                </p>
                <Badge variant="outline" className="text-orange-600">
                  Coming Soon
                </Badge>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}