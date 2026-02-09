import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Linkedin, Twitter, Instagram, Facebook, Plus, Trash2, Share2, CheckCircle2, Video, MessageCircle, Users } from "lucide-react";
import { HelpTooltip } from "@/components/HelpTooltip";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useState, useEffect, useCallback } from "react";
import { useLocation } from "wouter";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const platformConfig = {
  linkedin: {
    icon: Linkedin,
    name: "LinkedIn",
    color: "text-blue-600",
    description: "Connect your personal account and company pages",
  },
  twitter: {
    icon: Twitter,
    name: "X (Twitter)",
    color: "text-gray-800 dark:text-gray-200",
    description: "Connect your Twitter/X account",
  },
  facebook: {
    icon: Facebook,
    name: "Facebook",
    color: "text-blue-700",
    description: "Connect your Facebook pages and Instagram business accounts",
  },
  instagram: {
    icon: Instagram,
    name: "Instagram",
    color: "text-pink-600",
    description: "Connect via Facebook (discovers Instagram business accounts)",
  },
  tiktok: {
    icon: Video,
    name: "TikTok",
    color: "text-gray-900 dark:text-gray-100",
    description: "Short-form video content and viral trends",
  },
  threads: {
    icon: MessageCircle,
    name: "Threads",
    color: "text-gray-800 dark:text-gray-200",
    description: "Text-based conversations and community",
  }
};

type Connector = {
  id: string;
  platform: string;
  isActive: boolean;
  createdAt: string;
  profiles: {
    id: string;
    profileId: string;
    displayName: string;
    profileType: string;
    isShared: boolean;
  }[];
};

type SharedProfile = {
  id: string;
  profileId: string;
  platform: string;
  displayName: string;
  profileType: string;
  canPost: boolean;
  canViewAnalytics: boolean;
  sharedBy: string;
  sharedByName: string;
  isOwner: boolean;
};

function getTabFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  const tab = params.get("tab");
  if (tab === "shared" || tab === "platforms") return tab;
  return "connectors";
}

function setTabInUrl(tab: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("tab", tab);
  window.history.pushState({}, "", url.toString());
}

function ConnectorsTab() {
  const { toast } = useToast();
  const [connectorToDelete, setConnectorToDelete] = useState<string | null>(null);
  const [profilesToShare, setProfilesToShare] = useState<string[]>([]);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const success = urlParams.get('success');
    const error = urlParams.get('error');
    const profiles = urlParams.get('profiles');

    if (success === 'true') {
      toast({
        title: "Account Connected!",
        description: `Successfully connected and discovered ${profiles || 0} profile(s).`,
      });
      window.history.replaceState({}, document.title, window.location.pathname + "?tab=connectors");
      queryClient.invalidateQueries({ queryKey: ['/api/connectors'] });
    } else if (error) {
      toast({
        title: "Connection Failed",
        description: error === 'oauth_failed' ? "Failed to complete OAuth flow." : `Error: ${error}`,
        variant: "destructive"
      });
      window.history.replaceState({}, document.title, window.location.pathname + "?tab=connectors");
    }
  }, [toast]);

  const { data: connectorsData, isLoading } = useQuery<{ connectors: Connector[] }>({
    queryKey: ['/api/connectors'],
  });

  const connectors = connectorsData?.connectors || [];

  const connectMutation = useMutation({
    mutationFn: async (platform: string) => {
      const token = await window.Clerk?.session?.getToken();
      const response = await fetch(`/api/connectors/${platform}/auth`, {
        credentials: 'include',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (!response.ok) {
        throw new Error('Failed to initiate OAuth');
      }
      return response.json();
    },
    onSuccess: (data) => {
      window.location.href = data.authUrl;
    },
    onError: () => {
      toast({
        title: "Connection Failed",
        description: "Failed to initiate OAuth connection.",
        variant: "destructive"
      });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (connectorId: string) => {
      return apiRequest('DELETE', `/api/connectors/${connectorId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/connectors'] });
      toast({
        title: "Connector Removed",
        description: "Your social account connection has been removed.",
      });
      setConnectorToDelete(null);
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to remove connector.",
        variant: "destructive"
      });
    }
  });

  const shareMutation = useMutation({
    mutationFn: async (profileIds: string[]) => {
      const token = await window.Clerk?.session?.getToken();
      const userResponse = await fetch('/api/tenants/current', {
        credentials: 'include',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (!userResponse.ok) throw new Error('Failed to get tenant');
      const userData = await userResponse.json();

      return apiRequest('POST', '/api/connectors/share', {
        profileIds,
        tenantId: userData.tenant.id
      });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['/api/connectors'] });
      queryClient.invalidateQueries({ queryKey: ['/api/profiles/shared'] });
      toast({
        title: "Profiles Shared",
        description: `${(data as any).sharedCount} profile(s) shared with your team.`,
      });
      setProfilesToShare([]);
    },
    onError: () => {
      toast({
        title: "Sharing Failed",
        description: "Failed to share profiles with your team.",
        variant: "destructive"
      });
    }
  });

  const availablePlatforms = Object.entries(platformConfig).filter(
    ([key]) => !connectors.some(c => c.platform === key)
  );

  const handleShare = () => {
    if (profilesToShare.length > 0) {
      shareMutation.mutate(profilesToShare);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h3 className="text-lg font-semibold" data-testid="heading-my-connectors">My Connectors</h3>
          <p className="text-sm text-muted-foreground">
            Connect your social media accounts to share with your team
          </p>
        </div>
        {profilesToShare.length > 0 && (
          <Button
            onClick={handleShare}
            disabled={shareMutation.isPending}
            data-testid="button-share-selected"
          >
            <Share2 className="mr-2 h-4 w-4" />
            Share {profilesToShare.length} Selected
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full"></div>
        </div>
      ) : (
        <>
          {connectors.length > 0 && (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold">Connected Accounts</h3>
              {connectors.map((connector) => {
                const config = platformConfig[connector.platform as keyof typeof platformConfig];
                if (!config) return null;
                const IconComponent = config.icon;

                return (
                  <Card key={connector.id} data-testid={`card-connector-${connector.id}`}>
                    <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
                      <div className="flex items-center space-x-3">
                        <div className={`${config.color}`}>
                          <IconComponent className="h-6 w-6" />
                        </div>
                        <div>
                          <CardTitle className="text-lg">{config.name}</CardTitle>
                          <CardDescription className="text-sm">
                            Connected {new Date(connector.createdAt).toLocaleDateString()}
                          </CardDescription>
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setConnectorToDelete(connector.id)}
                        data-testid={`button-delete-connector-${connector.id}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-2">
                        <p className="text-sm font-medium">Profiles ({connector.profiles.length})</p>
                        <div className="space-y-2">
                          {connector.profiles.map((profile) => (
                            <div
                              key={profile.id}
                              className="flex items-center justify-between gap-2 p-2 rounded-md bg-muted/50"
                              data-testid={`profile-${profile.id}`}
                            >
                              <div className="flex items-center space-x-2">
                                <input
                                  type="checkbox"
                                  checked={profilesToShare.includes(profile.id) || profile.isShared}
                                  disabled={profile.isShared}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setProfilesToShare([...profilesToShare, profile.id]);
                                    } else {
                                      setProfilesToShare(profilesToShare.filter(id => id !== profile.id));
                                    }
                                  }}
                                  className="h-4 w-4"
                                  data-testid={`checkbox-profile-${profile.id}`}
                                />
                                <span className="text-sm font-medium">{profile.displayName}</span>
                                <Badge variant="outline" className="text-xs">
                                  {profile.profileType}
                                </Badge>
                              </div>
                              {profile.isShared && (
                                <Badge variant="secondary" className="text-xs">
                                  <CheckCircle2 className="mr-1 h-3 w-3" />
                                  Shared
                                </Badge>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}

          {availablePlatforms.length > 0 && (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold">Add New Connection</h3>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {availablePlatforms.map(([key, config]) => {
                  const IconComponent = config.icon;
                  const isDisabled = 'disabled' in config ? (config.disabled as boolean) : false;

                  return (
                    <Card key={key} data-testid={`card-add-${key}`}>
                      <CardHeader>
                        <div className="flex items-center space-x-3">
                          <div className={config.color}>
                            <IconComponent className="h-6 w-6" />
                          </div>
                          <CardTitle>{config.name}</CardTitle>
                        </div>
                        <CardDescription>{config.description}</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Button
                          onClick={() => connectMutation.mutate(key)}
                          disabled={connectMutation.isPending || isDisabled}
                          className="w-full"
                          data-testid={`button-connect-${key}`}
                        >
                          <Plus className="mr-2 h-4 w-4" />
                          Connect {config.name}
                        </Button>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      <AlertDialog open={!!connectorToDelete} onOpenChange={() => setConnectorToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Connector?</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove the connection and unshare all associated profiles from your team.
              You can reconnect at any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => connectorToDelete && deleteMutation.mutate(connectorToDelete)}
              data-testid="button-confirm-delete"
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SharedProfilesTab() {
  const { toast } = useToast();
  const [profileToUnshare, setProfileToUnshare] = useState<SharedProfile | null>(null);

  const { data: profilesData, isLoading } = useQuery<{ profiles: SharedProfile[] }>({
    queryKey: ['/api/profiles/shared'],
  });

  const profiles = profilesData?.profiles || [];

  const unshareMutation = useMutation({
    mutationFn: async (shareId: string) => {
      return apiRequest('DELETE', `/api/profiles/shared/${shareId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/profiles/shared'] });
      queryClient.invalidateQueries({ queryKey: ['/api/connectors'] });
      toast({
        title: "Profile Unshared",
        description: "The profile has been removed from your team.",
      });
      setProfileToUnshare(null);
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to unshare profile.",
        variant: "destructive"
      });
    }
  });

  const profilesByPlatform = profiles.reduce((acc, profile) => {
    if (!acc[profile.platform]) {
      acc[profile.platform] = [];
    }
    acc[profile.platform].push(profile);
    return acc;
  }, {} as Record<string, SharedProfile[]>);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h3 className="text-lg font-semibold" data-testid="heading-shared-profiles">Shared Profiles</h3>
          <p className="text-sm text-muted-foreground">
            Social media profiles available for your team to post from
          </p>
        </div>
        <Badge variant="secondary" className="text-sm">
          <Users className="mr-1 h-4 w-4" />
          {profiles.length} Profile{profiles.length !== 1 ? 's' : ''}
        </Badge>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full"></div>
        </div>
      ) : profiles.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Users className="h-12 w-12 text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold mb-2">No Shared Profiles</h3>
            <p className="text-sm text-muted-foreground text-center max-w-sm">
              Team members haven't shared any social profiles yet. Connect accounts in "My Connectors" and share them with the team.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {Object.entries(profilesByPlatform).map(([platform, platformProfiles]) => {
            const config = platformConfig[platform as keyof typeof platformConfig];
            if (!config) return null;
            const IconComponent = config.icon;

            return (
              <div key={platform} className="space-y-4">
                <div className="flex items-center space-x-3">
                  <div className={config.color}>
                    <IconComponent className="h-5 w-5" />
                  </div>
                  <h3 className="text-lg font-semibold">{config.name}</h3>
                  <Badge variant="outline">{platformProfiles.length}</Badge>
                </div>

                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {platformProfiles.map((profile) => (
                    <Card key={profile.id} data-testid={`card-profile-${profile.id}`}>
                      <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0 pb-3">
                        <div className="space-y-1 flex-1">
                          <CardTitle className="text-base">{profile.displayName}</CardTitle>
                          <CardDescription className="text-xs">
                            Shared by {profile.sharedByName}
                          </CardDescription>
                        </div>
                        {profile.isOwner && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setProfileToUnshare(profile)}
                            data-testid={`button-unshare-${profile.id}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </CardHeader>
                      <CardContent className="space-y-2">
                        <div className="flex items-center space-x-2">
                          <Badge variant="secondary" className="text-xs">
                            {profile.profileType}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {profile.canPost && (
                            <Badge variant="outline" className="text-xs">
                              Can Post
                            </Badge>
                          )}
                          {profile.canViewAnalytics && (
                            <Badge variant="outline" className="text-xs">
                              View Analytics
                            </Badge>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <AlertDialog open={!!profileToUnshare} onOpenChange={() => setProfileToUnshare(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unshare Profile?</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove "{profileToUnshare?.displayName}" from your team's shared profiles.
              Team members won't be able to post to this account anymore.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-unshare">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => profileToUnshare && unshareMutation.mutate(profileToUnshare.id)}
              data-testid="button-confirm-unshare"
            >
              Unshare
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PlatformsTab() {
  const [, setLocation] = useLocation();

  const { data: accountsData } = useQuery<{accounts: Array<{platform: string, isConnected: boolean}>}>({
    queryKey: ['/api/social/accounts'],
  });

  const connectedAccounts: Record<string, number> = {
    linkedin: 0,
    twitter: 0,
    instagram: 0,
    facebook: 0,
    tiktok: 0,
    threads: 0,
  };

  if (accountsData?.accounts) {
    accountsData.accounts.forEach((account) => {
      if (account.isConnected && account.platform in connectedAccounts) {
        connectedAccounts[account.platform]++;
      }
    });
  }

  const platforms = Object.entries(platformConfig).map(([key, config]) => ({
    key,
    ...config,
    count: connectedAccounts[key] || 0,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold">Connected Platforms</h3>
        <p className="text-sm text-muted-foreground">
          View and manage accounts by platform
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {platforms.map((platform) => {
          const IconComponent = platform.icon;
          return (
            <Card
              key={platform.key}
              className="cursor-pointer hover-elevate"
              onClick={() => setLocation(`/accounts/${platform.key}`)}
              data-testid={`card-platform-${platform.key}`}
            >
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
                <div className="flex items-center space-x-3">
                  <div className={platform.color}>
                    <IconComponent className="h-6 w-6" />
                  </div>
                  <CardTitle className="text-base">{platform.name}</CardTitle>
                </div>
                <Badge variant={platform.count > 0 ? "default" : "outline"}>
                  {platform.count}
                </Badge>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">{platform.description}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export default function Accounts() {
  const [activeTab, setActiveTab] = useState(getTabFromUrl);

  const { data: profilesData } = useQuery<{ profiles: SharedProfile[] }>({
    queryKey: ['/api/profiles/shared'],
  });
  const sharedCount = profilesData?.profiles?.length || 0;

  useEffect(() => {
    const handlePopState = () => {
      setActiveTab(getTabFromUrl());
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const handleTabChange = useCallback((value: string) => {
    setActiveTab(value);
    setTabInUrl(value);
  }, []);

  return (
    <div className="flex-1 space-y-6 p-4 md:p-8 pt-6">
      <div>
        <h2 className="text-3xl font-bold tracking-tight" data-testid="heading-accounts">Accounts</h2>
        <p className="text-muted-foreground">
          Manage your social media connections and shared profiles
        </p>
        <HelpTooltip content="Connect your social media accounts here, then share them with your team. Use the Platforms tab to see all connected accounts by platform." />
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList>
          <TabsTrigger value="connectors" data-testid="tab-connectors">
            My Connectors
          </TabsTrigger>
          <TabsTrigger value="shared" data-testid="tab-shared" className="gap-2">
            Shared Profiles
            {sharedCount > 0 && (
              <Badge variant="secondary" className="ml-1">
                {sharedCount}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="platforms" data-testid="tab-platforms">
            Platforms
          </TabsTrigger>
        </TabsList>

        <TabsContent value="connectors">
          <ConnectorsTab />
        </TabsContent>
        <TabsContent value="shared">
          <SharedProfilesTab />
        </TabsContent>
        <TabsContent value="platforms">
          <PlatformsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
