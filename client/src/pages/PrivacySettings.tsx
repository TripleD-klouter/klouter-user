import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { 
  Shield, 
  Sparkles, 
  Users, 
  Lock, 
  TrendingUp,
  CheckCircle2,
  XCircle,
  Info
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Skeleton } from "@/components/ui/skeleton";

interface TenantSettings {
  autoApproveAIPosts: boolean;
  shareDataForAILearning: boolean;
}

export default function PrivacySettings() {
  const { toast } = useToast();
  const [localSettings, setLocalSettings] = useState<TenantSettings | null>(null);

  // Fetch current settings
  const { data: settings, isLoading } = useQuery<TenantSettings>({
    queryKey: ['/api/settings/tenant'],
  });

  // Update local state when settings change
  if (settings && !localSettings) {
    setLocalSettings(settings);
  }

  // Update settings mutation
  const updateMutation = useMutation({
    mutationFn: async (updates: Partial<TenantSettings>) => {
      const response = await fetch('/api/settings/tenant', {
        method: 'PATCH',
        body: JSON.stringify(updates),
        headers: { 'Content-Type': 'application/json' },
      });
      if (!response.ok) throw new Error('Failed to update settings');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/settings/tenant'] });
      toast({
        title: "Settings Updated",
        description: "Your privacy settings have been saved successfully.",
      });
    },
    onError: () => {
      toast({
        title: "Update Failed",
        description: "Failed to update your privacy settings. Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleToggleAILearning = (enabled: boolean) => {
    setLocalSettings(prev => prev ? { ...prev, shareDataForAILearning: enabled } : null);
    updateMutation.mutate({ shareDataForAILearning: enabled });
  };

  if (isLoading || !settings || !localSettings) {
    return (
      <div className="container mx-auto p-6 max-w-4xl space-y-6">
        <div>
          <h1 className="text-3xl font-bold">Privacy Settings</h1>
          <p className="text-muted-foreground">Manage how your data is used</p>
        </div>
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-1/3" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-20 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6 max-w-4xl space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold" data-testid="heading-privacy-settings">Privacy Settings</h1>
        <p className="text-muted-foreground">Manage how your data is used to improve AI content generation</p>
      </div>

      {/* AI Learning Settings */}
      <Card data-testid="card-ai-learning">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="p-2 bg-primary/10 rounded-md">
              <Sparkles className="h-5 w-5 text-primary" />
            </div>
            <div className="flex-1">
              <CardTitle>AI Learning & Improvement</CardTitle>
              <CardDescription>
                Help improve AI-generated content by sharing anonymized performance data
              </CardDescription>
            </div>
            <Switch
              checked={localSettings.shareDataForAILearning}
              onCheckedChange={handleToggleAILearning}
              disabled={updateMutation.isPending}
              data-testid="toggle-ai-learning"
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Current Status */}
          <Alert data-testid={localSettings.shareDataForAILearning ? "alert-enabled" : "alert-disabled"}>
            <div className="flex items-center gap-2">
              {localSettings.shareDataForAILearning ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-green-500" />
                  <AlertDescription className="text-green-700 dark:text-green-400">
                    <strong>Enabled:</strong> You're helping improve AI content for everyone. Thank you!
                  </AlertDescription>
                </>
              ) : (
                <>
                  <XCircle className="h-4 w-4 text-muted-foreground" />
                  <AlertDescription className="text-muted-foreground">
                    <strong>Disabled:</strong> Your performance data is kept private and not used for AI learning.
                  </AlertDescription>
                </>
              )}
            </div>
          </Alert>

          <Separator />

          {/* What's Shared */}
          <div>
            <h4 className="font-medium mb-3 flex items-center gap-2">
              <TrendingUp className="h-4 w-4" />
              What's Shared When Enabled
            </h4>
            <div className="space-y-2">
              <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-md">
                <CheckCircle2 className="h-4 w-4 text-green-500 mt-0.5 shrink-0" />
                <div className="flex-1">
                  <p className="text-sm"><strong>Performance metrics:</strong> Engagement rates, impressions, likes, comments</p>
                </div>
              </div>
              <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-md">
                <CheckCircle2 className="h-4 w-4 text-green-500 mt-0.5 shrink-0" />
                <div className="flex-1">
                  <p className="text-sm"><strong>Content patterns:</strong> Topics, hashtags, content types (questions, tips, etc.)</p>
                </div>
              </div>
              <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-md">
                <CheckCircle2 className="h-4 w-4 text-green-500 mt-0.5 shrink-0" />
                <div className="flex-1">
                  <p className="text-sm"><strong>Industry insights:</strong> What works well in your industry and on different platforms</p>
                </div>
              </div>
            </div>
          </div>

          <Separator />

          {/* What's Protected */}
          <div>
            <h4 className="font-medium mb-3 flex items-center gap-2">
              <Lock className="h-4 w-4" />
              What's Always Protected
            </h4>
            <div className="space-y-2">
              <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-md">
                <Shield className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
                <div className="flex-1">
                  <p className="text-sm"><strong>Personal information:</strong> Your name, email, company details are never shared</p>
                </div>
              </div>
              <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-md">
                <Shield className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
                <div className="flex-1">
                  <p className="text-sm"><strong>Account identifiers:</strong> User IDs and tenant IDs are stripped from all shared data</p>
                </div>
              </div>
              <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-md">
                <Shield className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
                <div className="flex-1">
                  <p className="text-sm"><strong>Raw content:</strong> Only patterns and performance metrics are shared, not full post content</p>
                </div>
              </div>
            </div>
          </div>

          <Separator />

          {/* Benefits */}
          <div>
            <h4 className="font-medium mb-3 flex items-center gap-2">
              <Users className="h-4 w-4" />
              Benefits of Sharing
            </h4>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="p-3 bg-primary/5 border border-primary/20 rounded-md">
                <div className="flex items-center gap-2 mb-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  <span className="font-medium text-sm">Better AI Content</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  AI learns what works in your industry to generate more effective posts
                </p>
              </div>
              <div className="p-3 bg-primary/5 border border-primary/20 rounded-md">
                <div className="flex items-center gap-2 mb-2">
                  <TrendingUp className="h-4 w-4 text-primary" />
                  <span className="font-medium text-sm">Industry Insights</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Access aggregated insights about what's trending in your industry
                </p>
              </div>
              <div className="p-3 bg-primary/5 border border-primary/20 rounded-md">
                <div className="flex items-center gap-2 mb-2">
                  <Users className="h-4 w-4 text-primary" />
                  <span className="font-medium text-sm">Community Impact</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Help other businesses succeed with data-driven content strategies
                </p>
              </div>
              <div className="p-3 bg-primary/5 border border-primary/20 rounded-md">
                <div className="flex items-center gap-2 mb-2">
                  <CheckCircle2 className="h-4 w-4 text-primary" />
                  <span className="font-medium text-sm">Continuous Learning</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  AI gets smarter over time, improving content quality for everyone
                </p>
              </div>
            </div>
          </div>

          {/* Privacy Notice */}
          <Alert>
            <Info className="h-4 w-4" />
            <AlertDescription>
              <strong>Your data, your choice.</strong> You can enable or disable AI learning at any time. 
              When disabled, your data remains completely private. When enabled, all shared data is automatically 
              anonymized to protect your privacy while helping improve AI for everyone.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>

      {/* Additional Privacy Info */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Data Security & Compliance
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-start gap-3">
            <Badge variant="secondary">Encryption</Badge>
            <p className="text-sm text-muted-foreground flex-1">
              All data is encrypted in transit and at rest using industry-standard encryption protocols.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <Badge variant="secondary">Anonymization</Badge>
            <p className="text-sm text-muted-foreground flex-1">
              Cross-tenant data sharing uses automatic anonymization to remove all personal identifiers.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <Badge variant="secondary">Control</Badge>
            <p className="text-sm text-muted-foreground flex-1">
              You maintain full control over your data and can opt out of AI learning at any time.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
