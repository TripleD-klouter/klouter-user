import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Settings as SettingsIcon, Bell, Shield, Palette, Globe, Key, Sparkles } from "lucide-react";
import { useUser } from "@clerk/clerk-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

export default function Settings() {
  const { user } = useUser();
  const { toast } = useToast();

  // Fetch tenant settings
  const { data: tenantSettings, isLoading: settingsLoading } = useQuery<{ autoApproveAIPosts: boolean }>({
    queryKey: ['/api/settings/tenant'],
  });

  // Mutation to update tenant settings
  const updateSettingsMutation = useMutation({
    mutationFn: async (data: { autoApproveAIPosts: boolean }) => {
      const response = await apiRequest('PATCH', '/api/settings/tenant', data);
      return await response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/settings/tenant'] });
      toast({
        title: "Settings updated",
        description: "Your tenant settings have been saved successfully.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update settings. Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleAutoApproveToggle = (checked: boolean) => {
    updateSettingsMutation.mutate({ autoApproveAIPosts: checked });
  };

  return (
    <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
      <div className="flex items-center justify-between space-y-2">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Settings</h2>
          <p className="text-muted-foreground">
            Manage your account preferences and platform settings
          </p>
        </div>
      </div>

      <div className="grid gap-4">
        {/* AI Post Approval Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Sparkles className="h-5 w-5" />
              <span>AI Post Approval</span>
            </CardTitle>
            <CardDescription>
              Configure how AI-generated posts are handled in your workflow
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="auto-approve-ai-posts">Require approval for AI-generated posts</Label>
                <p className="text-sm text-muted-foreground">
                  When enabled, AI-generated posts will be sent to the approval queue instead of being auto-scheduled
                </p>
              </div>
              <Switch 
                id="auto-approve-ai-posts" 
                checked={!tenantSettings?.autoApproveAIPosts}
                onCheckedChange={(checked) => handleAutoApproveToggle(!checked)}
                disabled={settingsLoading || updateSettingsMutation.isPending}
                data-testid="switch-auto-approve-ai-posts" 
              />
            </div>
          </CardContent>
        </Card>

        {/* Profile Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <SettingsIcon className="h-5 w-5" />
              <span>Profile Settings</span>
            </CardTitle>
            <CardDescription>
              Manage your personal information and account details
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="firstName">First Name</Label>
                  <div className="mt-1 p-2 bg-muted rounded-md text-sm">
                    {user?.firstName || "Not set"}
                  </div>
                </div>
                <div>
                  <Label htmlFor="lastName">Last Name</Label>
                  <div className="mt-1 p-2 bg-muted rounded-md text-sm">
                    {user?.lastName || "Not set"}
                  </div>
                </div>
              </div>
              <div>
                <Label htmlFor="email">Email Address</Label>
                <div className="mt-1 p-2 bg-muted rounded-md text-sm">
                  {user?.emailAddresses[0]?.emailAddress}
                </div>
              </div>
              <Button variant="outline" data-testid="button-edit-profile">
                Edit Profile in Clerk
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Notification Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Bell className="h-5 w-5" />
              <span>Notifications</span>
            </CardTitle>
            <CardDescription>
              Configure how you receive notifications about your posts and account
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="email-notifications">Email Notifications</Label>
                <p className="text-sm text-muted-foreground">
                  Receive email updates about post performance and account activity
                </p>
              </div>
              <Switch id="email-notifications" defaultChecked data-testid="switch-email-notifications" />
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="post-alerts">Post Alerts</Label>
                <p className="text-sm text-muted-foreground">
                  Get notified when scheduled posts are published
                </p>
              </div>
              <Switch id="post-alerts" defaultChecked data-testid="switch-post-alerts" />
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="engagement-alerts">Engagement Alerts</Label>
                <p className="text-sm text-muted-foreground">
                  Receive notifications for high-performing posts and milestones
                </p>
              </div>
              <Switch id="engagement-alerts" data-testid="switch-engagement-alerts" />
            </div>
          </CardContent>
        </Card>

        {/* Security Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Shield className="h-5 w-5" />
              <span>Security</span>
            </CardTitle>
            <CardDescription>
              Manage your account security and connected social platforms
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>Two-Factor Authentication</Label>
                <p className="text-sm text-muted-foreground">
                  Managed through your Clerk account settings
                </p>
              </div>
              <Button variant="outline" size="sm" data-testid="button-manage-2fa">
                Manage in Clerk
              </Button>
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>Connected Accounts</Label>
                <p className="text-sm text-muted-foreground">
                  Manage your connected social media accounts
                </p>
              </div>
              <Button variant="outline" size="sm" data-testid="button-manage-connections">
                <Key className="mr-2 h-4 w-4" />
                Manage Connections
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Preferences */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Palette className="h-5 w-5" />
              <span>Preferences</span>
            </CardTitle>
            <CardDescription>
              Customize your platform experience and default settings
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="auto-save">Auto-save Drafts</Label>
                <p className="text-sm text-muted-foreground">
                  Automatically save your posts as drafts while composing
                </p>
              </div>
              <Switch id="auto-save" defaultChecked data-testid="switch-auto-save" />
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="analytics-tracking">Analytics Tracking</Label>
                <p className="text-sm text-muted-foreground">
                  Allow detailed analytics collection for better insights
                </p>
              </div>
              <Switch id="analytics-tracking" defaultChecked data-testid="switch-analytics-tracking" />
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>Default Time Zone</Label>
                <p className="text-sm text-muted-foreground">
                  Your local time zone for scheduling posts
                </p>
              </div>
              <Badge variant="outline">
                <Globe className="mr-1 h-3 w-3" />
                {Intl.DateTimeFormat().resolvedOptions().timeZone}
              </Badge>
            </div>
          </CardContent>
        </Card>

        {/* Account Actions */}
        <Card>
          <CardHeader>
            <CardTitle className="text-destructive">Danger Zone</CardTitle>
            <CardDescription>
              Irreversible actions that affect your account
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between p-4 border border-destructive rounded-lg">
              <div>
                <h4 className="text-sm font-medium">Delete Account</h4>
                <p className="text-sm text-muted-foreground">
                  Permanently delete your account and all associated data
                </p>
              </div>
              <Button variant="destructive" size="sm" data-testid="button-delete-account">
                Delete Account
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}