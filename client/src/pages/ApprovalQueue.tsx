import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Linkedin, Twitter, Instagram, Facebook, Video, MessageCircle, CheckCircle, XCircle, Edit, Trash2, Clock, Eye, Users, Loader2 } from "lucide-react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";

interface SocialProfile {
  id: string;
  platform: string;
  accountName: string;
  isConnected: boolean;
}

// Helper function to parse N8N content format (handles JSON with post_text field)
function parseContentText(content: string): string {
  if (!content) return "";
  
  try {
    // Check if content looks like JSON
    const trimmed = content.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('"')) {
      // Try to parse the JSON directly first
      try {
        const obj = JSON.parse(trimmed);
        // Extract post_text or text field and convert \n to actual newlines
        let text = obj.post_text || obj.text || obj.content || "";
        if (typeof text === 'string') {
          // Handle literal \n characters that weren't converted
          text = text.replace(/\\n/g, '\n');
        }
        return text || JSON.stringify(obj, null, 2);
      } catch {
        // Handle double-escaped JSON string (e.g., from N8N)
        let cleanStr = trimmed;
        // Remove outer quotes if present
        if (cleanStr.startsWith('"') && cleanStr.endsWith('"')) {
          cleanStr = cleanStr.slice(1, -1);
        }
        // Unescape escaped quotes and backslashes
        cleanStr = cleanStr.replace(/\\"/g, '"');
        cleanStr = cleanStr.replace(/\\\\/g, '\\');
        
        try {
          const obj = JSON.parse(cleanStr);
          let text = obj.post_text || obj.text || obj.content || "";
          if (typeof text === 'string') {
            text = text.replace(/\\n/g, '\n');
          }
          return text || JSON.stringify(obj, null, 2);
        } catch {
          // Return original content if all parsing fails
          return content;
        }
      }
    }
    return content;
  } catch {
    return content;
  }
}

const platformIcons = {
  linkedin: { Icon: Linkedin, color: "text-blue-600" },
  twitter: { Icon: Twitter, color: "text-gray-800 dark:text-gray-200" },
  instagram: { Icon: Instagram, color: "text-pink-600" },
  facebook: { Icon: Facebook, color: "text-blue-700" },
  tiktok: { Icon: Video, color: "text-gray-900 dark:text-gray-100" },
  threads: { Icon: MessageCircle, color: "text-gray-800 dark:text-gray-200" },
};

const statusVariants = {
  pending_approval: { variant: "outline" as const, label: "Pending" },
  approved: { variant: "default" as const, label: "Approved" },
  rejected: { variant: "destructive" as const, label: "Rejected" },
};

interface ProfileInfo {
  id: string;
  profileName: string;
  profileHandle: string | null;
  avatarUrl: string | null;
  platform?: string;
}

interface Approval {
  approval: {
    id: string;
    content: string;
    mediaUrls: string[] | null;
    platform: string;
    scheduledFor: string | null;
    approvalStatus: string;
    batchId: string | null;
    createdAt: string;
    rejectionReason: string | null;
    profileIds: string[] | null;
  };
  user: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string;
  } | null;
  profile: ProfileInfo | null;
  profiles: ProfileInfo[];
}

export default function ApprovalQueue() {
  const [selectedTab, setSelectedTab] = useState("pending_approval");
  const [editingApproval, setEditingApproval] = useState<Approval | null>(null);
  const [editedContent, setEditedContent] = useState("");
  const [editedProfileIds, setEditedProfileIds] = useState<string[]>([]);
  const [rejectingApproval, setRejectingApproval] = useState<Approval | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [viewingApproval, setViewingApproval] = useState<Approval | null>(null);
  const [selectedApprovalIds, setSelectedApprovalIds] = useState<string[]>([]);
  const [bulkProfileDialogOpen, setBulkProfileDialogOpen] = useState(false);
  const [bulkProfileIds, setBulkProfileIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;
  const { toast } = useToast();

  // Fetch connected profiles when edit dialog or bulk dialog is open (lazy load)
  const { data: accountsData } = useQuery<{ accounts: SocialProfile[] }>({
    queryKey: ['/api/social/accounts'],
    enabled: !!editingApproval || bulkProfileDialogOpen, // Fetch when either dialog is open
  });
  const connectedProfiles = accountsData?.accounts?.filter(p => p.isConnected) || [];

  // Clear selection when tab changes
  const handleTabChange = (value: string) => {
    setSelectedTab(value);
    setSelectedApprovalIds([]);
    setCurrentPage(1);
  };

  // Toggle selection of an approval
  const toggleApprovalSelection = (approvalId: string) => {
    setSelectedApprovalIds(prev =>
      prev.includes(approvalId)
        ? prev.filter(id => id !== approvalId)
        : [...prev, approvalId]
    );
  };

  // Select all pending approvals
  const selectAllPending = () => {
    const pendingApprovals = approvals.filter(a => a.approval.approvalStatus === 'pending_approval');
    if (selectedApprovalIds.length === pendingApprovals.length) {
      setSelectedApprovalIds([]);
    } else {
      setSelectedApprovalIds(pendingApprovals.map(a => a.approval.id));
    }
  };

  // Toggle profile for bulk selection
  const toggleBulkProfile = (profileId: string) => {
    setBulkProfileIds(prev =>
      prev.includes(profileId)
        ? prev.filter(id => id !== profileId)
        : [...prev, profileId]
    );
  };

  const { data: approvalsData, isLoading, isFetching } = useQuery<{ 
    approvals: Approval[]; 
    pendingCount: number;
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }>({
    queryKey: selectedTab !== 'all' 
      ? [`/api/post-approvals?status=${selectedTab}&page=${currentPage}&limit=${pageSize}`]
      : [`/api/post-approvals?page=${currentPage}&limit=${pageSize}`],
  });

  const approvals = approvalsData?.approvals || [];
  const pendingCount = approvalsData?.pendingCount || 0;
  const pendingApprovals = approvals.filter(a => a.approval.approvalStatus === 'pending_approval');

  const approveMutation = useMutation({
    mutationFn: (approvalId: string) =>
      apiRequest('PATCH', `/api/post-approvals/${approvalId}/approve`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals'] });
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals/count'] });
      toast({
        title: "Post approved",
        description: "The post has been approved and created successfully.",
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Approval failed",
        description: error.message || "Failed to approve post.",
      });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ approvalId, reason }: { approvalId: string; reason: string }) =>
      apiRequest('PATCH', `/api/post-approvals/${approvalId}/reject`, { reason }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals'] });
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals/count'] });
      setRejectingApproval(null);
      setRejectionReason("");
      toast({
        title: "Post rejected",
        description: "The post has been rejected.",
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Rejection failed",
        description: error.message || "Failed to reject post.",
      });
    },
  });

  const editMutation = useMutation({
    mutationFn: ({ approvalId, content, profileIds }: { approvalId: string; content: string; profileIds?: string[] }) =>
      apiRequest('PATCH', `/api/post-approvals/${approvalId}`, { content, profileIds }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals'] });
      setEditingApproval(null);
      setEditedContent("");
      setEditedProfileIds([]);
      toast({
        title: "Approval updated",
        description: "The post content has been updated.",
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Update failed",
        description: error.message || "Failed to update approval.",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (approvalId: string) =>
      apiRequest('DELETE', `/api/post-approvals/${approvalId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals'] });
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals/count'] });
      toast({
        title: "Approval deleted",
        description: "The approval has been removed.",
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Deletion failed",
        description: error.message || "Failed to delete approval.",
      });
    },
  });

  const bulkUpdateMutation = useMutation({
    mutationFn: async ({ approvalIds, profileIds }: { approvalIds: string[]; profileIds: string[] }) => {
      const results = await Promise.all(
        approvalIds.map(id => apiRequest('PATCH', `/api/post-approvals/${id}`, { profileIds }))
      );
      return results;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals'] });
      setBulkProfileDialogOpen(false);
      setSelectedApprovalIds([]);
      setBulkProfileIds([]);
      toast({
        title: "Profiles updated",
        description: `Updated profiles for ${selectedApprovalIds.length} post(s).`,
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Bulk update failed",
        description: error.message || "Failed to update profiles.",
      });
    },
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: async (approvalIds: string[]) => {
      // Single bulk delete request instead of one-by-one
      const response = await apiRequest('POST', '/api/post-approvals/bulk-delete', { approvalIds });
      return await response.json();
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals'] });
      queryClient.invalidateQueries({ queryKey: ['/api/post-approvals/count'] });
      setSelectedApprovalIds([]);
      toast({
        title: "Posts deleted",
        description: data.message || `Deleted ${data.deletedCount} post(s).`,
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Bulk delete failed",
        description: error.message || "Failed to delete posts.",
      });
    },
  });

  const handleBulkDelete = () => {
    if (selectedApprovalIds.length === 0) return;
    bulkDeleteMutation.mutate(selectedApprovalIds);
  };

  const handleBulkProfileUpdate = () => {
    if (selectedApprovalIds.length === 0 || bulkProfileIds.length === 0) {
      toast({
        variant: "destructive",
        title: "Selection required",
        description: "Please select posts and at least one profile.",
      });
      return;
    }
    bulkUpdateMutation.mutate({
      approvalIds: selectedApprovalIds,
      profileIds: bulkProfileIds,
    });
  };

  const openBulkProfileDialog = () => {
    setBulkProfileIds([]);
    setBulkProfileDialogOpen(true);
  };

  const handleApprove = (approvalId: string) => {
    approveMutation.mutate(approvalId);
  };

  const handleReject = () => {
    if (!rejectingApproval || !rejectionReason.trim()) {
      toast({
        variant: "destructive",
        title: "Rejection reason required",
        description: "Please provide a reason for rejection.",
      });
      return;
    }
    rejectMutation.mutate({
      approvalId: rejectingApproval.approval.id,
      reason: rejectionReason,
    });
  };

  const handleEdit = () => {
    if (!editingApproval || !editedContent.trim()) {
      toast({
        variant: "destructive",
        title: "Content required",
        description: "Please provide content for the post.",
      });
      return;
    }
    editMutation.mutate({
      approvalId: editingApproval.approval.id,
      content: editedContent,
      profileIds: editedProfileIds.length > 0 ? editedProfileIds : undefined,
    });
  };

  const handleDelete = (approvalId: string) => {
    if (confirm("Are you sure you want to delete this approval? This action cannot be undone.")) {
      deleteMutation.mutate(approvalId);
    }
  };

  const openEditDialog = (approval: Approval) => {
    setEditingApproval(approval);
    // Use parsed content for editing so user sees clean text
    setEditedContent(parseContentText(approval.approval.content));
    // Use profileIds array if available, otherwise fall back to single profile
    const existingIds = approval.approval.profileIds || (approval.profile?.id ? [approval.profile.id] : []);
    setEditedProfileIds(existingIds);
  };

  const handleProfileToggle = (profileId: string) => {
    setEditedProfileIds(prev => 
      prev.includes(profileId)
        ? prev.filter(id => id !== profileId)
        : [...prev, profileId]
    );
  };

  const openRejectDialog = (approval: Approval) => {
    setRejectingApproval(approval);
    setRejectionReason("");
  };

  const renderApprovalCard = (item: Approval) => {
    const { approval, user, profile, profiles } = item;
    const platformKey = approval.platform as keyof typeof platformIcons;
    const platformData = platformIcons[platformKey] || platformIcons.linkedin;
    const PlatformIcon = platformData.Icon;
    const statusData = statusVariants[approval.approvalStatus as keyof typeof statusVariants] || statusVariants.pending_approval;
    
    // Parse the content to display properly formatted text
    const displayContent = parseContentText(approval.content);
    
    // Get profile names to display (use profiles array if available, otherwise single profile)
    const displayProfiles = profiles && profiles.length > 0 ? profiles : (profile ? [profile] : []);
    const profilesDisplay = displayProfiles.length > 0 
      ? displayProfiles.map(p => p.profileName).join(", ")
      : "No Profile Selected";

    const isSelected = selectedApprovalIds.includes(approval.id);
    const isPending = approval.approvalStatus === 'pending_approval';

    return (
      <Card 
        key={approval.id} 
        className={`hover-elevate cursor-pointer ${isSelected ? 'ring-2 ring-primary' : ''}`}
        data-testid={`card-approval-${approval.id}`}
        onClick={() => setViewingApproval(item)}
      >
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {isPending && (
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => toggleApprovalSelection(approval.id)}
                  onClick={(e) => e.stopPropagation()}
                  className="h-4 w-4 rounded border-gray-300 cursor-pointer flex-shrink-0"
                  data-testid={`checkbox-approval-${approval.id}`}
                />
              )}
              <div className="flex -space-x-1 flex-shrink-0">
                {displayProfiles.length > 0 ? (
                  displayProfiles.slice(0, 3).map((p, idx) => {
                    const pKey = (p.platform || approval.platform) as keyof typeof platformIcons;
                    const pData = platformIcons[pKey] || platformIcons.linkedin;
                    const PIco = pData.Icon;
                    return <PIco key={idx} className={`${pData.color} bg-background rounded-full`} size={18} />;
                  })
                ) : (
                  <PlatformIcon className={`${platformData.color}`} size={20} />
                )}
                {displayProfiles.length > 3 && (
                  <span className="text-xs text-muted-foreground ml-1">+{displayProfiles.length - 3}</span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <CardTitle className="text-sm font-medium truncate" data-testid={`text-profile-${approval.id}`}>
                  {profilesDisplay}
                </CardTitle>
                {displayProfiles.length === 1 && displayProfiles[0]?.profileHandle && (
                  <CardDescription className="text-xs truncate">
                    {displayProfiles[0].profileHandle}
                  </CardDescription>
                )}
                {displayProfiles.length > 1 && (
                  <CardDescription className="text-xs truncate">
                    {displayProfiles.length} profiles selected
                  </CardDescription>
                )}
              </div>
            </div>
            <Badge variant={statusData.variant} className="flex-shrink-0" data-testid={`badge-status-${approval.id}`}>
              {statusData.label}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="pb-3">
          <p className="text-sm text-muted-foreground line-clamp-3 whitespace-pre-wrap" data-testid={`text-content-${approval.id}`}>
            {displayContent.slice(0, 200)}
            {displayContent.length > 200 && "..."}
          </p>
          {approval.scheduledFor && (
            <div className="flex items-center gap-1 mt-2 text-xs text-muted-foreground">
              <Clock size={14} />
              <span data-testid={`text-scheduled-${approval.id}`}>
                {format(new Date(approval.scheduledFor), "MMM d, yyyy 'at' h:mm a")}
              </span>
            </div>
          )}
          {user && (
            <p className="text-xs text-muted-foreground mt-2">
              By: {user.firstName && user.lastName ? `${user.firstName} ${user.lastName}` : user.email}
            </p>
          )}
          {approval.rejectionReason && (
            <div className="mt-2 p-2 bg-destructive/10 rounded text-xs text-destructive">
              <strong>Rejection reason:</strong> {approval.rejectionReason}
            </div>
          )}
        </CardContent>
        <CardFooter className="flex gap-2 flex-wrap" onClick={(e) => e.stopPropagation()}>
          {approval.approvalStatus === 'pending_approval' && (
            <>
              <Button
                size="sm"
                onClick={(e) => { e.stopPropagation(); handleApprove(approval.id); }}
                disabled={approveMutation.isPending}
                data-testid={`button-approve-${approval.id}`}
              >
                <CheckCircle size={14} className="mr-1" />
                Approve
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={(e) => { e.stopPropagation(); openRejectDialog(item); }}
                disabled={rejectMutation.isPending}
                data-testid={`button-reject-${approval.id}`}
              >
                <XCircle size={14} className="mr-1" />
                Reject
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={(e) => { e.stopPropagation(); openEditDialog(item); }}
                disabled={editMutation.isPending}
                data-testid={`button-edit-${approval.id}`}
              >
                <Edit size={14} className="mr-1" />
                Edit
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={(e) => { e.stopPropagation(); handleDelete(approval.id); }}
            disabled={deleteMutation.isPending}
            className="ml-auto"
            data-testid={`button-delete-${approval.id}`}
          >
            <Trash2 size={14} />
          </Button>
        </CardFooter>
      </Card>
    );
  };

  const renderContent = () => {
    if (isLoading) {
      return (
        <div className="flex-1 space-y-6 p-4 md:p-8 pt-6" data-testid="loading-state">
          <div className="flex items-center justify-between">
            <div>
              <Skeleton className="h-8 w-48 mb-2" />
              <Skeleton className="h-4 w-72" />
            </div>
          </div>

          <div className="flex gap-2">
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-9 w-24" />
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Card key={i}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-1">
                      <Skeleton className="h-5 w-5 rounded-full" />
                      <div className="flex-1">
                        <Skeleton className="h-4 w-32 mb-1" />
                        <Skeleton className="h-3 w-20" />
                      </div>
                    </div>
                    <Skeleton className="h-5 w-16" />
                  </div>
                </CardHeader>
                <CardContent className="pb-3">
                  <Skeleton className="h-3 w-full mb-2" />
                  <Skeleton className="h-3 w-full mb-2" />
                  <Skeleton className="h-3 w-3/4" />
                </CardContent>
                <CardFooter className="flex gap-2">
                  <Skeleton className="h-8 w-20" />
                  <Skeleton className="h-8 w-20" />
                  <Skeleton className="h-8 w-16" />
                </CardFooter>
              </Card>
            ))}
          </div>
        </div>
      );
    }

    if (approvals.length === 0) {
      return (
        <Card className="p-8">
          <div className="text-center">
            <h3 className="text-lg font-semibold mb-2" data-testid="text-empty-state">
              No approvals found
            </h3>
            <p className="text-sm text-muted-foreground">
              {selectedTab === 'all'
                ? "There are no post approvals yet."
                : `There are no ${selectedTab.replace('_', ' ')} approvals.`}
            </p>
          </div>
        </Card>
      );
    }

    return (
      <>
        {isFetching && !isLoading && (
          <div className="flex items-center justify-center py-2">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            <span className="text-sm text-muted-foreground ml-2">Updating...</span>
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {approvals.map(renderApprovalCard)}
        </div>
        {approvalsData && approvalsData.totalPages > 1 && (
          <div className="flex items-center justify-between gap-4 pt-4">
            <p className="text-sm text-muted-foreground">
              Showing {((currentPage - 1) * pageSize) + 1}-{Math.min(currentPage * pageSize, approvalsData.total)} of {approvalsData.total} items
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1 || isFetching}
                data-testid="button-prev-page"
              >
                Previous
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {currentPage} of {approvalsData.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(p => Math.min(approvalsData.totalPages, p + 1))}
                disabled={currentPage === approvalsData.totalPages || isFetching}
                data-testid="button-next-page"
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </>
    );
  };

  const isBulkOperationInProgress = bulkDeleteMutation.isPending || bulkUpdateMutation.isPending;

  return (
    <div className="h-full overflow-auto p-6 relative">
      {/* Loading overlay for bulk operations */}
      {isBulkOperationInProgress && (
        <div className="absolute inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center" data-testid="loading-overlay">
          <div className="flex flex-col items-center gap-4 p-6 bg-card rounded-lg border shadow-lg">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <div className="text-center">
              <p className="font-semibold text-lg">
                {bulkDeleteMutation.isPending ? "Deleting posts..." : "Updating posts..."}
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                Processing {selectedApprovalIds.length} item(s). Please wait.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold" data-testid="text-page-title">
              Approval Queue
            </h1>
            <p className="text-muted-foreground mt-1">
              Review and manage posts awaiting approval
            </p>
          </div>
          {pendingCount > 0 && (
            <Badge variant="default" className="text-lg px-4 py-2" data-testid="badge-pending-count">
              {pendingCount} Pending
            </Badge>
          )}
        </div>

        <Tabs value={selectedTab} onValueChange={handleTabChange} data-testid="tabs-filter">
          <TabsList>
            <TabsTrigger value="all" data-testid="tab-all">All</TabsTrigger>
            <TabsTrigger value="pending_approval" data-testid="tab-pending">Pending</TabsTrigger>
            <TabsTrigger value="approved" data-testid="tab-approved">Approved</TabsTrigger>
            <TabsTrigger value="rejected" data-testid="tab-rejected">Rejected</TabsTrigger>
          </TabsList>
          
          {/* Select All row - always visible when there are pending approvals */}
          {pendingApprovals.length > 0 && (
            <div className="flex items-center gap-3 mt-4 p-3 bg-muted/50 rounded-md border">
              <input
                type="checkbox"
                checked={selectedApprovalIds.length > 0 && selectedApprovalIds.length === pendingApprovals.length}
                onChange={() => {
                  if (selectedApprovalIds.length === pendingApprovals.length) {
                    setSelectedApprovalIds([]);
                  } else {
                    setSelectedApprovalIds(pendingApprovals.map(a => a.approval.id));
                  }
                }}
                className="h-4 w-4 rounded border-gray-300 cursor-pointer"
                data-testid="checkbox-select-all"
              />
              <span className="text-sm">
                {selectedApprovalIds.length === 0 
                  ? `Select all ${pendingApprovals.length} pending posts`
                  : selectedApprovalIds.length === pendingApprovals.length
                    ? `All ${pendingApprovals.length} pending posts selected`
                    : `${selectedApprovalIds.length} of ${pendingApprovals.length} selected`
                }
              </span>
            </div>
          )}
          
          {/* Bulk action bar - shows when items are selected */}
          {selectedApprovalIds.length > 0 && (
            <div className="flex items-center gap-3 mt-2 p-3 bg-primary/10 rounded-md border border-primary/20">
              <span className="text-sm font-medium">{selectedApprovalIds.length} selected</span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={openBulkProfileDialog}
                  data-testid="button-bulk-assign-profiles"
                >
                  <Users className="h-4 w-4 mr-1" />
                  Assign Profiles
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={handleBulkDelete}
                  disabled={bulkDeleteMutation.isPending}
                  data-testid="button-bulk-delete"
                >
                  <Trash2 className="h-4 w-4 mr-1" />
                  {bulkDeleteMutation.isPending ? "Deleting..." : "Delete Selected"}
                </Button>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setSelectedApprovalIds([])}
                className="ml-auto"
                data-testid="button-clear-selection"
              >
                Clear Selection
              </Button>
            </div>
          )}
          
          <TabsContent value={selectedTab} className="mt-6">
            {renderContent()}
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={!!editingApproval} onOpenChange={(open) => !open && setEditingApproval(null)}>
        <DialogContent data-testid="dialog-edit">
          <DialogHeader>
            <DialogTitle>Edit Approval Content</DialogTitle>
            <DialogDescription>
              Make changes to the post content. The approval status will remain pending.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Target Profiles</Label>
              <p className="text-xs text-muted-foreground mb-2">Select one or more profiles to post to</p>
              <div className="space-y-2 max-h-48 overflow-y-auto border rounded-md p-3">
                {connectedProfiles.map((profile) => {
                  const platformKey = profile.platform as keyof typeof platformIcons;
                  const platformData = platformIcons[platformKey] || platformIcons.linkedin;
                  const PlatformIcon = platformData.Icon;
                  const isSelected = editedProfileIds.includes(profile.id);
                  return (
                    <div 
                      key={profile.id} 
                      className={`flex items-center gap-3 p-2 rounded-md cursor-pointer hover-elevate ${isSelected ? 'bg-primary/10 border border-primary/30' : 'border border-transparent'}`}
                      onClick={() => handleProfileToggle(profile.id)}
                      data-testid={`checkbox-profile-${profile.id}`}
                    >
                      <input 
                        type="checkbox" 
                        checked={isSelected}
                        onChange={(e) => { e.stopPropagation(); handleProfileToggle(profile.id); }}
                        onClick={(e) => e.stopPropagation()}
                        className="h-4 w-4 rounded border-gray-300 cursor-pointer"
                      />
                      <PlatformIcon className={`h-4 w-4 ${platformData.color} flex-shrink-0`} />
                      <span className="text-sm">{profile.accountName}</span>
                    </div>
                  );
                })}
              </div>
              {connectedProfiles.length === 0 && (
                <p className="text-xs text-muted-foreground">No connected profiles available.</p>
              )}
              {editedProfileIds.length > 0 && (
                <p className="text-xs text-muted-foreground">{editedProfileIds.length} profile(s) selected</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="content">Post Content</Label>
              <Textarea
                id="content"
                value={editedContent}
                onChange={(e) => setEditedContent(e.target.value)}
                rows={8}
                placeholder="Enter post content..."
                data-testid="textarea-edit-content"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingApproval(null)} data-testid="button-cancel-edit">
              Cancel
            </Button>
            <Button onClick={handleEdit} disabled={editMutation.isPending} data-testid="button-save-edit">
              {editMutation.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!rejectingApproval} onOpenChange={(open) => !open && setRejectingApproval(null)}>
        <DialogContent data-testid="dialog-reject">
          <DialogHeader>
            <DialogTitle>Reject Post</DialogTitle>
            <DialogDescription>
              Please provide a reason for rejecting this post.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="reason">Rejection Reason</Label>
              <Textarea
                id="reason"
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                rows={4}
                placeholder="Enter reason for rejection..."
                data-testid="textarea-rejection-reason"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectingApproval(null)} data-testid="button-cancel-reject">
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleReject}
              disabled={rejectMutation.isPending}
              data-testid="button-confirm-reject"
            >
              {rejectMutation.isPending ? "Rejecting..." : "Reject Post"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewingApproval} onOpenChange={(open) => !open && setViewingApproval(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh]" data-testid="dialog-view">
          <DialogHeader>
            <div className="flex items-center gap-2">
              {viewingApproval && (() => {
                const platformKey = viewingApproval.approval.platform as keyof typeof platformIcons;
                const platformData = platformIcons[platformKey] || platformIcons.linkedin;
                const PlatformIcon = platformData.Icon;
                return <PlatformIcon className={platformData.color} size={20} />;
              })()}
              <DialogTitle>
                {viewingApproval?.profile?.profileName || "Post Content"}
              </DialogTitle>
            </div>
            <DialogDescription>
              {viewingApproval?.approval.scheduledFor && (
                <span className="flex items-center gap-1">
                  <Clock size={14} />
                  Scheduled for {format(new Date(viewingApproval.approval.scheduledFor), "MMM d, yyyy 'at' h:mm a")}
                </span>
              )}
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="max-h-[50vh]">
            <div className="py-4">
              <p className="text-sm whitespace-pre-wrap leading-relaxed" data-testid="text-view-content">
                {viewingApproval && parseContentText(viewingApproval.approval.content)}
              </p>
            </div>
          </ScrollArea>
          <DialogFooter className="flex gap-2 flex-wrap sm:flex-nowrap">
            {viewingApproval?.approval.approvalStatus === 'pending_approval' && (
              <>
                <Button
                  onClick={() => {
                    handleApprove(viewingApproval.approval.id);
                    setViewingApproval(null);
                  }}
                  disabled={approveMutation.isPending}
                  data-testid="button-view-approve"
                >
                  <CheckCircle size={14} className="mr-1" />
                  Approve
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => {
                    setViewingApproval(null);
                    if (viewingApproval) openRejectDialog(viewingApproval);
                  }}
                  data-testid="button-view-reject"
                >
                  <XCircle size={14} className="mr-1" />
                  Reject
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setViewingApproval(null);
                    if (viewingApproval) openEditDialog(viewingApproval);
                  }}
                  data-testid="button-view-edit"
                >
                  <Edit size={14} className="mr-1" />
                  Edit
                </Button>
              </>
            )}
            <Button variant="ghost" onClick={() => setViewingApproval(null)} data-testid="button-close-view">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Profile Assignment Dialog */}
      <Dialog open={bulkProfileDialogOpen} onOpenChange={setBulkProfileDialogOpen}>
        <DialogContent data-testid="dialog-bulk-profiles">
          <DialogHeader>
            <DialogTitle>Assign Profiles to {selectedApprovalIds.length} Post(s)</DialogTitle>
            <DialogDescription>
              Select which social profiles should receive the selected posts.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Label className="mb-2 block">Select Profiles</Label>
            <div className="space-y-2 max-h-60 overflow-y-auto border rounded-md p-3">
              {connectedProfiles.map((profile) => {
                const platformKey = profile.platform as keyof typeof platformIcons;
                const platformData = platformIcons[platformKey] || platformIcons.linkedin;
                const PlatformIcon = platformData.Icon;
                const isSelected = bulkProfileIds.includes(profile.id);
                return (
                  <div 
                    key={profile.id} 
                    className={`flex items-center gap-3 p-2 rounded-md cursor-pointer hover-elevate ${isSelected ? 'bg-primary/10 border border-primary/30' : 'border border-transparent'}`}
                    onClick={() => toggleBulkProfile(profile.id)}
                    data-testid={`checkbox-bulk-profile-${profile.id}`}
                  >
                    <input 
                      type="checkbox" 
                      checked={isSelected}
                      onChange={(e) => { e.stopPropagation(); toggleBulkProfile(profile.id); }}
                      onClick={(e) => e.stopPropagation()}
                      className="h-4 w-4 rounded border-gray-300 cursor-pointer"
                    />
                    <PlatformIcon className={`h-4 w-4 ${platformData.color} flex-shrink-0`} />
                    <span className="text-sm">{profile.accountName}</span>
                  </div>
                );
              })}
            </div>
            {connectedProfiles.length === 0 && (
              <p className="text-sm text-muted-foreground">No connected profiles available.</p>
            )}
            {bulkProfileIds.length > 0 && (
              <p className="text-xs text-muted-foreground mt-2">{bulkProfileIds.length} profile(s) selected</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkProfileDialogOpen(false)} data-testid="button-cancel-bulk">
              Cancel
            </Button>
            <Button 
              onClick={handleBulkProfileUpdate} 
              disabled={bulkUpdateMutation.isPending || bulkProfileIds.length === 0}
              data-testid="button-apply-bulk"
            >
              {bulkUpdateMutation.isPending ? "Updating..." : `Apply to ${selectedApprovalIds.length} Post(s)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
