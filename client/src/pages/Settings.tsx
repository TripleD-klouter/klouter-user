import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { 
  AlertDialog, 
  AlertDialogAction, 
  AlertDialogCancel, 
  AlertDialogContent, 
  AlertDialogDescription, 
  AlertDialogFooter, 
  AlertDialogHeader, 
  AlertDialogTitle 
} from "@/components/ui/alert-dialog";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Settings as SettingsIcon, Bell, Shield, Palette, Globe, Key, Sparkles, Briefcase, Plus, X, Wand2, Loader2, AlertTriangle, Download, Upload, FileText, LogOut, Lock, TrendingUp, Users, CheckCircle2, XCircle, Info, ChevronDown } from "lucide-react";
import { useUser, useClerk } from "@clerk/clerk-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useState, useEffect } from "react";
import type { BrandProfile } from "@shared/schema";

export default function Settings() {
  const { user } = useUser();
  const { signOut } = useClerk();
  const { toast } = useToast();

  // Fetch tenant settings
  const { data: tenantSettings, isLoading: settingsLoading } = useQuery<{ autoApproveAIPosts: boolean; shareDataForAILearning: boolean }>({
    queryKey: ['/api/settings/tenant'],
  });

  // Fetch brand profile
  const brandProfileQuery = useQuery<BrandProfile>({
    queryKey: ['/api/brand-profiles'],
    retry: (failureCount, error: any) => {
      // Don't retry on 403 (Forbidden) or 404 errors
      // Error message format is "STATUS: message" from throwIfResNotOk
      if (error instanceof Error && (error.message.startsWith('403:') || error.message.startsWith('404:'))) {
        return false;
      }
      return failureCount < 3;
    },
  });

  const { data: brandProfile, isLoading: brandProfileLoading } = brandProfileQuery;

  // Check if user has permission to manage brand profile
  // Show only if query status is 'success' OR if error is 404 (profile not created yet)
  // Hide during loading/error states except for 404
  const errorStatus = brandProfileQuery.error instanceof Error 
    ? parseInt(brandProfileQuery.error.message.split(':')[0]) 
    : null;
  const hasPermission = brandProfileQuery.status === 'success' || errorStatus === 404;

  // Brand profile state
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [brandVoiceSummary, setBrandVoiceSummary] = useState('');
  const [toneTraits, setToneTraits] = useState<string[]>([]);
  const [targetAudience, setTargetAudience] = useState('');
  const [industries, setIndustries] = useState<string[]>([]);
  const [topics, setTopics] = useState<string[]>([]);
  const [brandKeywords, setBrandKeywords] = useState<string[]>([]);
  const [communicationGoals, setCommunicationGoals] = useState<string[]>([]);
  const [additionalContext, setAdditionalContext] = useState('');
  const [brandDocumentUrls, setBrandDocumentUrls] = useState<string[]>([]);
  
  // Temporary input states for arrays
  const [newIndustry, setNewIndustry] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [newKeyword, setNewKeyword] = useState('');
  
  // Privacy section state
  const [privacyLearnMoreOpen, setPrivacyLearnMoreOpen] = useState(false);

  // Delete account dialog states
  const [showDeleteWarning, setShowDeleteWarning] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  // Initialize brand profile form when data is loaded
  useEffect(() => {
    if (brandProfile) {
      setWebsiteUrl(brandProfile.websiteUrl || '');
      setBrandVoiceSummary(brandProfile.brandVoiceSummary || '');
      setToneTraits(brandProfile.toneTraits || []);
      setTargetAudience(brandProfile.targetAudience || '');
      setIndustries(brandProfile.industries || []);
      setTopics(brandProfile.topics || []);
      setBrandKeywords(brandProfile.brandKeywords || []);
      setCommunicationGoals(brandProfile.communicationGoals || []);
      setAdditionalContext(brandProfile.additionalContext || '');
      setBrandDocumentUrls(brandProfile.brandDocumentUrls || []);
    }
  }, [brandProfile]);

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

  // Mutation to update AI learning setting
  const updateAILearningMutation = useMutation({
    mutationFn: async (data: { shareDataForAILearning: boolean }) => {
      const response = await apiRequest('PATCH', '/api/settings/tenant', data);
      return await response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/settings/tenant'] });
      toast({
        title: "Privacy settings updated",
        description: "Your AI learning preference has been saved successfully.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update privacy settings. Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleAILearningToggle = (checked: boolean) => {
    updateAILearningMutation.mutate({ shareDataForAILearning: checked });
  };

  // Mutation to update or create brand profile
  const updateBrandProfileMutation = useMutation({
    mutationFn: async (data: Partial<BrandProfile>) => {
      try {
        // Try to update first
        const response = await apiRequest('PATCH', '/api/brand-profiles', data);
        return await response.json();
      } catch (error: any) {
        // If profile doesn't exist (404), create it instead
        if (error.message?.includes('404:')) {
          const response = await apiRequest('POST', '/api/brand-profiles', data);
          return await response.json();
        }
        throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/brand-profiles'] });
      toast({
        title: "Brand profile saved",
        description: "Your brand profile has been saved successfully.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to save brand profile. Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleSaveBrandProfile = () => {
    updateBrandProfileMutation.mutate({
      websiteUrl: websiteUrl || null,
      brandVoiceSummary: brandVoiceSummary || null,
      toneTraits,
      targetAudience: targetAudience || null,
      industries,
      topics,
      brandKeywords,
      communicationGoals,
      additionalContext: additionalContext || null,
      brandDocumentUrls,
    });
  };

  const handleToggleToneTrait = (trait: string) => {
    setToneTraits(prev => 
      prev.includes(trait) ? prev.filter(t => t !== trait) : [...prev, trait]
    );
  };

  const handleAddIndustry = () => {
    if (newIndustry.trim()) {
      setIndustries(prev => [...prev, newIndustry.trim()]);
      setNewIndustry('');
    }
  };

  const handleAddTopic = () => {
    if (newTopic.trim()) {
      setTopics(prev => [...prev, newTopic.trim()]);
      setNewTopic('');
    }
  };

  const handleAddKeyword = () => {
    if (newKeyword.trim()) {
      setBrandKeywords(prev => [...prev, newKeyword.trim()]);
      setNewKeyword('');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    let uploadCount = 0;
    const currentCount = brandDocumentUrls.length;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      
      // Check total count with running counter
      if (currentCount + uploadCount >= 5) {
        toast({
          title: "Too Many Files",
          description: "Maximum 5 files allowed",
          variant: "destructive"
        });
        break;
      }
      
      // Validate file type
      if (!file.name.endsWith('.md')) {
        toast({
          title: "Invalid File",
          description: `${file.name} is not a .md file`,
          variant: "destructive"
        });
        continue;
      }

      // Validate file size (5MB)
      if (file.size > 5 * 1024 * 1024) {
        toast({
          title: "File Too Large",
          description: `${file.name} exceeds 5MB`,
          variant: "destructive"
        });
        continue;
      }

      // Upload file
      try {
        const formData = new FormData();
        formData.append('file', file);

        const token = await window.Clerk?.session?.getToken();
        const headers: HeadersInit = {};
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }

        const response = await fetch('/api/brand-documents/upload', {
          method: 'POST',
          headers,
          body: formData,
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || 'Upload failed');
        }

        const result = await response.json();
        
        // Add to brand document URLs
        setBrandDocumentUrls(prev => [...prev, result.url]);
        uploadCount++; // Increment successful upload count

        toast({
          title: "File Uploaded",
          description: `${file.name} uploaded successfully`,
        });
      } catch (error) {
        console.error('File upload error:', error);
        toast({
          title: "Upload Failed",
          description: error instanceof Error ? error.message : 'Failed to upload file',
          variant: "destructive"
        });
      }
    }

    // Reset file input
    e.target.value = '';
  };

  const handleFileDelete = async (url: string) => {
    try {
      // Extract filename from URL
      const filename = url.split('/').pop();
      if (!filename) throw new Error('Invalid filename');

      const token = await window.Clerk?.session?.getToken();
      const headers: HeadersInit = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const response = await fetch(`/api/brand-documents/${encodeURIComponent(filename)}`, {
        method: 'DELETE',
        headers,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Delete failed');
      }

      setBrandDocumentUrls(prev => prev.filter(u => u !== url));

      toast({
        title: "File Deleted",
        description: "Brand document removed successfully",
      });
    } catch (error) {
      console.error('File delete error:', error);
      toast({
        title: "Delete Failed",
        description: error instanceof Error ? error.message : 'Failed to delete file',
        variant: "destructive"
      });
    }
  };

  // Mutation to analyze website
  const analyzeWebsiteMutation = useMutation({
    mutationFn: async (url: string) => {
      const response = await apiRequest('POST', '/api/brand-profiles/analyze', { websiteUrl: url });
      return await response.json();
    },
    onSuccess: (data) => {
      // Update form with analyzed data
      if (data.brandVoiceSummary) setBrandVoiceSummary(data.brandVoiceSummary);
      if (data.toneTraits?.length) setToneTraits(data.toneTraits);
      if (data.targetAudience) setTargetAudience(data.targetAudience);
      if (data.industries?.length) setIndustries(data.industries);
      if (data.topics?.length) setTopics(data.topics);
      if (data.brandKeywords?.length) setBrandKeywords(data.brandKeywords);
      
      toast({
        title: "Website analyzed successfully",
        description: "Brand profile information has been extracted and populated in the form.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Analysis failed",
        description: error.message || "Failed to analyze website. Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleAnalyzeWebsite = () => {
    if (!websiteUrl.trim()) {
      toast({
        title: "Website URL required",
        description: "Please enter a website URL to analyze.",
        variant: "destructive",
      });
      return;
    }
    
    toast({
      title: "Analyzing website",
      description: "Please wait while we extract brand information from your website...",
    });
    
    analyzeWebsiteMutation.mutate(websiteUrl);
  };

  // Mutation to delete account
  const deleteAccountMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest('DELETE', '/api/account');
      // Handle empty response (204 No Content)
      if (response.status === 204 || response.headers.get('content-length') === '0') {
        return { success: true };
      }
      return await response.json();
    },
    onSuccess: async () => {
      toast({
        title: "Account deleted",
        description: "Your account has been permanently deleted. You will be logged out.",
      });
      // Sign out from Clerk to clear the session before redirecting
      try {
        await signOut();
        // Redirect after sign out
        setTimeout(() => {
          window.location.href = '/';
        }, 1000);
      } catch (error) {
        console.error("Error signing out after deletion:", error);
        // Force redirect even if sign out fails
        window.location.href = '/';
      }
    },
    onError: (error: Error) => {
      toast({
        title: "Deletion failed",
        description: error.message || "Failed to delete account. Please try again.",
        variant: "destructive",
      });
    },
  });

  // Mutation to export data
  const exportDataMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest('POST', '/api/account/export');
      return await response.json();
    },
    onSuccess: (data) => {
      // Create a blob from the data
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = window.URL.createObjectURL(blob);
      
      // Create a temporary link and trigger download
      const link = document.createElement('a');
      link.href = url;
      link.download = `socialconnect-data-export-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      
      // Cleanup
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      
      toast({
        title: "Data exported successfully",
        description: "Your data has been downloaded to your device.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Export failed",
        description: error.message || "Failed to export data. Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleExportData = () => {
    exportDataMutation.mutate();
  };

  const handleDeleteAccount = () => {
    setShowDeleteWarning(true);
  };

  const handleProceedToConfirm = () => {
    setShowDeleteWarning(false);
    setShowDeleteConfirm(true);
  };

  const handleConfirmDelete = () => {
    if (deleteConfirmText === 'delete all of my account') {
      deleteAccountMutation.mutate(undefined, {
        onSuccess: () => {
          setShowDeleteConfirm(false);
          setDeleteConfirmText('');
        }
      });
    } else {
      toast({
        title: "Confirmation text doesn't match",
        description: "Please type exactly: delete all of my account",
        variant: "destructive",
      });
    }
  };

  const handleLogout = async () => {
    try {
      await signOut();
      toast({
        title: "Logged out successfully",
        description: "You have been signed out of your account.",
      });
    } catch (error) {
      toast({
        title: "Logout failed",
        description: "An error occurred while logging out. Please try again.",
        variant: "destructive",
      });
    }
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

        {/* Brand Profile Settings - Only show for admins */}
        {hasPermission && <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Briefcase className="h-5 w-5" />
              <span>Brand Profile</span>
            </CardTitle>
            <CardDescription>
              Manage your brand voice, industry topics, and marketing resources
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Website URL */}
            <div>
              <Label htmlFor="website-url">Website URL</Label>
              <div className="flex gap-2">
                <Input
                  id="website-url"
                  type="url"
                  placeholder="https://example.com"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  disabled={brandProfileLoading || updateBrandProfileMutation.isPending || analyzeWebsiteMutation.isPending}
                  data-testid="input-website-url"
                />
                <Button
                  variant="outline"
                  onClick={handleAnalyzeWebsite}
                  disabled={!websiteUrl.trim() || brandProfileLoading || analyzeWebsiteMutation.isPending}
                  data-testid="button-analyze-website"
                >
                  <Wand2 className="mr-2 h-4 w-4" />
                  {analyzeWebsiteMutation.isPending ? "Analyzing..." : "Analyze"}
                </Button>
              </div>
              <p className="text-sm text-muted-foreground mt-1">
                Enter your website URL and click Analyze to automatically extract brand information
              </p>
            </div>

            <Separator />

            {/* Brand Voice Summary */}
            <div>
              <Label htmlFor="brand-voice-summary">Brand Voice Summary</Label>
              <Textarea
                id="brand-voice-summary"
                placeholder="Describe your brand's unique voice and personality..."
                value={brandVoiceSummary}
                onChange={(e) => setBrandVoiceSummary(e.target.value)}
                disabled={brandProfileLoading || updateBrandProfileMutation.isPending}
                rows={3}
                data-testid="textarea-brand-voice-summary"
              />
            </div>

            <Separator />

            {/* Tone Traits */}
            <div>
              <Label>Tone Traits</Label>
              <div className="mt-2 flex flex-wrap gap-2">
                {['Professional', 'Friendly', 'Authoritative', 'Casual', 'Inspirational', 'Educational'].map(trait => (
                  <Badge
                    key={trait}
                    variant={toneTraits.includes(trait) ? 'default' : 'outline'}
                    className="cursor-pointer"
                    onClick={() => handleToggleToneTrait(trait)}
                    data-testid={`badge-tone-${trait.toLowerCase()}`}
                  >
                    {trait}
                  </Badge>
                ))}
              </div>
            </div>

            <Separator />

            {/* Target Audience */}
            <div>
              <Label htmlFor="target-audience">Target Audience</Label>
              <Input
                id="target-audience"
                placeholder="e.g., Small business owners, Tech professionals..."
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                disabled={brandProfileLoading || updateBrandProfileMutation.isPending}
                data-testid="input-target-audience"
              />
            </div>

            <Separator />

            {/* Industries */}
            <div>
              <Label>Industries</Label>
              <div className="mt-2 space-y-2">
                <div className="flex flex-wrap gap-2">
                  {industries.map((industry, index) => (
                    <Badge key={index} variant="secondary" data-testid={`badge-industry-${index}`}>
                      {industry}
                      <X
                        className="ml-1 h-3 w-3 cursor-pointer"
                        onClick={() => setIndustries(prev => prev.filter((_, i) => i !== index))}
                      />
                    </Badge>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Input
                    placeholder="Add industry..."
                    value={newIndustry}
                    onChange={(e) => setNewIndustry(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddIndustry())}
                    disabled={brandProfileLoading || updateBrandProfileMutation.isPending}
                    data-testid="input-new-industry"
                  />
                  <Button 
                    size="icon" 
                    variant="outline" 
                    onClick={handleAddIndustry}
                    disabled={!newIndustry.trim()}
                    data-testid="button-add-industry"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>

            <Separator />

            {/* Topics */}
            <div>
              <Label>Topics</Label>
              <div className="mt-2 space-y-2">
                <div className="flex flex-wrap gap-2">
                  {topics.map((topic, index) => (
                    <Badge key={index} variant="secondary" data-testid={`badge-topic-${index}`}>
                      {topic}
                      <X
                        className="ml-1 h-3 w-3 cursor-pointer"
                        onClick={() => setTopics(prev => prev.filter((_, i) => i !== index))}
                      />
                    </Badge>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Input
                    placeholder="Add topic..."
                    value={newTopic}
                    onChange={(e) => setNewTopic(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddTopic())}
                    disabled={brandProfileLoading || updateBrandProfileMutation.isPending}
                    data-testid="input-new-topic"
                  />
                  <Button 
                    size="icon" 
                    variant="outline" 
                    onClick={handleAddTopic}
                    disabled={!newTopic.trim()}
                    data-testid="button-add-topic"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>

            <Separator />

            {/* Keywords */}
            <div>
              <Label>Brand Keywords</Label>
              <div className="mt-2 space-y-2">
                <div className="flex flex-wrap gap-2">
                  {brandKeywords.map((keyword, index) => (
                    <Badge key={index} variant="secondary" data-testid={`badge-keyword-${index}`}>
                      {keyword}
                      <X
                        className="ml-1 h-3 w-3 cursor-pointer"
                        onClick={() => setBrandKeywords(prev => prev.filter((_, i) => i !== index))}
                      />
                    </Badge>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Input
                    placeholder="Add keyword..."
                    value={newKeyword}
                    onChange={(e) => setNewKeyword(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddKeyword())}
                    disabled={brandProfileLoading || updateBrandProfileMutation.isPending}
                    data-testid="input-new-keyword"
                  />
                  <Button 
                    size="icon" 
                    variant="outline" 
                    onClick={handleAddKeyword}
                    disabled={!newKeyword.trim()}
                    data-testid="button-add-keyword"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>

            <Separator />

            {/* Additional Context */}
            <div>
              <Label htmlFor="additional-context">Additional Context</Label>
              <Textarea
                id="additional-context"
                placeholder="Any additional brand information or guidelines..."
                value={additionalContext}
                onChange={(e) => setAdditionalContext(e.target.value)}
                disabled={brandProfileLoading || updateBrandProfileMutation.isPending}
                rows={3}
                data-testid="textarea-additional-context"
              />
            </div>

            <Separator />

            {/* Brand Documents */}
            <div>
              <Label>Brand Documents</Label>
              <p className="text-sm text-muted-foreground mb-3">
                Upload .md files to provide additional brand context (max 5 files, 5MB each)
              </p>
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Input
                    type="file"
                    accept=".md"
                    multiple
                    onChange={handleFileUpload}
                    disabled={brandDocumentUrls.length >= 5}
                    className="hidden"
                    id="file-upload-settings"
                    data-testid="input-file-upload-settings"
                  />
                  <Button
                    variant="outline"
                    onClick={() => document.getElementById("file-upload-settings")?.click()}
                    disabled={brandDocumentUrls.length >= 5}
                    data-testid="button-upload-files-settings"
                  >
                    <Upload className="mr-2 h-4 w-4" />
                    Upload Files
                  </Button>
                  <span className="text-sm text-muted-foreground">
                    {brandDocumentUrls.length}/5 files
                  </span>
                </div>

                {brandDocumentUrls.length > 0 && (
                  <div className="space-y-2">
                    {brandDocumentUrls.map((url, index) => {
                      const filename = url.split('/').pop() || url;
                      return (
                        <div
                          key={index}
                          className="flex items-center justify-between p-3 border rounded-md"
                          data-testid={`file-item-settings-${index}`}
                        >
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-muted-foreground" />
                            <span className="text-sm">{filename}</span>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleFileDelete(url)}
                            data-testid={`button-remove-file-settings-${index}`}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end pt-4">
              <Button
                onClick={handleSaveBrandProfile}
                disabled={brandProfileLoading || updateBrandProfileMutation.isPending}
                data-testid="button-save-brand-profile"
              >
                {updateBrandProfileMutation.isPending ? "Saving..." : "Save Brand Profile"}
              </Button>
            </div>
          </CardContent>
        </Card>}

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

        {/* Privacy & AI Learning */}
        <Card data-testid="card-ai-learning">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Shield className="h-5 w-5" />
              <span>Privacy & AI Learning</span>
            </CardTitle>
            <CardDescription>
              Control how your data is used to improve AI content generation
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="ai-learning-toggle">Share anonymized data for AI learning</Label>
                <p className="text-sm text-muted-foreground">
                  Help improve AI-generated content by sharing anonymized performance metrics. Personal information and raw content are never shared.
                </p>
              </div>
              <Switch
                id="ai-learning-toggle"
                checked={tenantSettings?.shareDataForAILearning ?? false}
                onCheckedChange={handleAILearningToggle}
                disabled={settingsLoading || updateAILearningMutation.isPending}
                data-testid="toggle-ai-learning"
              />
            </div>

            <Alert data-testid={tenantSettings?.shareDataForAILearning ? "alert-enabled" : "alert-disabled"}>
              <div className="flex items-center gap-2">
                {tenantSettings?.shareDataForAILearning ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
                    <AlertDescription className="text-green-700 dark:text-green-400">
                      <strong>Enabled:</strong> You are helping improve AI content for everyone. Thank you!
                    </AlertDescription>
                  </>
                ) : (
                  <>
                    <XCircle className="h-4 w-4 text-muted-foreground shrink-0" />
                    <AlertDescription className="text-muted-foreground">
                      <strong>Disabled:</strong> Your performance data is kept private and not used for AI learning.
                    </AlertDescription>
                  </>
                )}
              </div>
            </Alert>

            <Collapsible open={privacyLearnMoreOpen} onOpenChange={setPrivacyLearnMoreOpen}>
              <CollapsibleTrigger asChild>
                <Button variant="ghost" size="sm" className="flex items-center gap-1">
                  <Info className="h-4 w-4" />
                  Learn More
                  <ChevronDown className={`h-4 w-4 transition-transform ${privacyLearnMoreOpen ? 'rotate-180' : ''}`} />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-4 pt-4">
                <div>
                  <h4 className="font-medium mb-2 flex items-center gap-2">
                    <TrendingUp className="h-4 w-4" />
                    What is shared when enabled
                  </h4>
                  <div className="space-y-2">
                    <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-md">
                      <CheckCircle2 className="h-4 w-4 text-green-500 mt-0.5 shrink-0" />
                      <p className="text-sm"><strong>Performance metrics:</strong> Engagement rates, impressions, likes, comments</p>
                    </div>
                    <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-md">
                      <CheckCircle2 className="h-4 w-4 text-green-500 mt-0.5 shrink-0" />
                      <p className="text-sm"><strong>Content patterns:</strong> Topics, hashtags, content types (questions, tips, etc.)</p>
                    </div>
                    <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-md">
                      <CheckCircle2 className="h-4 w-4 text-green-500 mt-0.5 shrink-0" />
                      <p className="text-sm"><strong>Industry insights:</strong> What works well in your industry and on different platforms</p>
                    </div>
                  </div>
                </div>

                <Separator />

                <div>
                  <h4 className="font-medium mb-2 flex items-center gap-2">
                    <Lock className="h-4 w-4" />
                    What is always protected
                  </h4>
                  <div className="space-y-2">
                    <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-md">
                      <Shield className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
                      <p className="text-sm"><strong>Personal information:</strong> Your name, email, company details are never shared</p>
                    </div>
                    <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-md">
                      <Shield className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
                      <p className="text-sm"><strong>Account identifiers:</strong> User IDs and tenant IDs are stripped from all shared data</p>
                    </div>
                    <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-md">
                      <Shield className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
                      <p className="text-sm"><strong>Raw content:</strong> Only patterns and performance metrics are shared, not full post content</p>
                    </div>
                  </div>
                </div>

                <Separator />

                <div>
                  <h4 className="font-medium mb-2 flex items-center gap-2">
                    <Users className="h-4 w-4" />
                    Benefits of sharing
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
                        Access aggregated insights about what is trending in your industry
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

                <Alert>
                  <Info className="h-4 w-4" />
                  <AlertDescription>
                    <strong>Your data, your choice.</strong> You can enable or disable AI learning at any time.
                    When disabled, your data remains completely private. When enabled, all shared data is automatically
                    anonymized to protect your privacy while helping improve AI for everyone.
                  </AlertDescription>
                </Alert>
              </CollapsibleContent>
            </Collapsible>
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

        {/* Account Actions & GDPR Compliance */}
        <Card>
          <CardHeader>
            <CardTitle className="text-destructive">Data & Account Management</CardTitle>
            <CardDescription>
              Manage your session, export your data, or delete your account
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div>
                <h4 className="text-sm font-medium">Log Out</h4>
                <p className="text-sm text-muted-foreground">
                  Sign out of your account on this device
                </p>
              </div>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={handleLogout}
                data-testid="button-logout"
              >
                <LogOut className="mr-2 h-4 w-4" />
                Log Out
              </Button>
            </div>
            <Separator />
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div>
                <h4 className="text-sm font-medium">Export My Data</h4>
                <p className="text-sm text-muted-foreground">
                  Download all your account data in JSON format (GDPR compliance)
                </p>
              </div>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={handleExportData}
                disabled={exportDataMutation.isPending}
                data-testid="button-export-data"
              >
                {exportDataMutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Exporting...
                  </>
                ) : (
                  <>
                    <Download className="mr-2 h-4 w-4" />
                    Export Data
                  </>
                )}
              </Button>
            </div>
            <Separator />
            <div className="flex items-center justify-between p-4 border border-destructive rounded-lg">
              <div>
                <h4 className="text-sm font-medium">Delete Account</h4>
                <p className="text-sm text-muted-foreground">
                  Permanently delete your account and all associated data
                </p>
              </div>
              <Button 
                variant="destructive" 
                size="sm" 
                onClick={handleDeleteAccount}
                data-testid="button-delete-account"
              >
                Delete Account
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Website Analysis Loading Dialog */}
      <Dialog open={analyzeWebsiteMutation.isPending}>
        <DialogContent className="sm:max-w-md" data-testid="dialog-analyzing">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Loader2 className="h-5 w-5 animate-spin" />
              Analyzing Website
            </DialogTitle>
            <DialogDescription>
              Please wait while we analyze your website and extract brand information. This may take 10-30 seconds...
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-center py-6">
            <div className="flex flex-col items-center gap-4">
              <Loader2 className="h-12 w-12 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground text-center">
                Extracting brand voice, tone, industries, and topics from your website
              </p>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Account Warning Dialog - Step 1 */}
      <AlertDialog open={showDeleteWarning} onOpenChange={setShowDeleteWarning}>
        <AlertDialogContent data-testid="dialog-delete-warning">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Delete Account - Export Your Data First
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-3">
              <p>
                Before deleting your account, we strongly recommend exporting all your data.
              </p>
              <p className="font-medium">
                Once your account is deleted, all data will be permanently removed and cannot be recovered.
              </p>
              <p>
                If you haven't exported your data yet, please cancel this dialog and use the "Export My Data" button to download your information first.
              </p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete">Cancel</AlertDialogCancel>
            <Button 
              variant="destructive" 
              onClick={handleProceedToConfirm}
              data-testid="button-proceed-delete"
            >
              I Understand, Proceed to Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Account Confirmation Dialog - Step 2 */}
      <Dialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
        <DialogContent data-testid="dialog-delete-confirm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Confirm Account Deletion
            </DialogTitle>
            <DialogDescription className="space-y-4">
              <p>
                This action cannot be undone. This will permanently delete your account and remove all data from our servers.
              </p>
              <div className="space-y-2">
                <Label htmlFor="delete-confirm">
                  Type <span className="font-mono font-semibold">delete all of my account</span> to confirm:
                </Label>
                <Input
                  id="delete-confirm"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="delete all of my account"
                  data-testid="input-delete-confirm"
                  className="font-mono"
                />
              </div>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button 
              variant="outline"
              onClick={() => {
                setShowDeleteConfirm(false);
                setDeleteConfirmText('');
              }}
              data-testid="button-cancel-confirm"
            >
              Cancel
            </Button>
            <Button 
              variant="destructive" 
              onClick={handleConfirmDelete}
              disabled={deleteConfirmText !== 'delete all of my account' || deleteAccountMutation.isPending}
              data-testid="button-confirm-delete"
            >
              {deleteAccountMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                'Delete My Account Permanently'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}