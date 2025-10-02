import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Linkedin, Twitter, Instagram, Facebook, Trash2, Users, Video, MessageCircle } from "lucide-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useState } from "react";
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
  },
  twitter: {
    icon: Twitter,
    name: "X (Twitter)",
    color: "text-gray-800 dark:text-gray-200",
  },
  instagram: {
    icon: Instagram,
    name: "Instagram",
    color: "text-pink-600",
  },
  facebook: {
    icon: Facebook,
    name: "Facebook",
    color: "text-blue-700",
  },
  tiktok: {
    icon: Video,
    name: "TikTok",
    color: "text-gray-900 dark:text-gray-100",
  },
  threads: {
    icon: MessageCircle,
    name: "Threads",
    color: "text-gray-800 dark:text-gray-200",
  }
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

export default function SharedProfiles() {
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
    <div className="flex-1 space-y-6 p-4 md:p-8 pt-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight" data-testid="heading-shared-profiles">Shared Profiles</h2>
          <p className="text-muted-foreground">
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
