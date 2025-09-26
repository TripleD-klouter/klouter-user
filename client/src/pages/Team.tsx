import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Users, UserPlus, Mail, Settings, Shield, Loader2, Clock, RotateCcw, X } from "lucide-react";
import { useUser } from "@clerk/clerk-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useState } from "react";

export default function Team() {
  const { user } = useUser();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isInviteDialogOpen, setIsInviteDialogOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("");

  // Fetch team statistics
  const { data: teamStats, isLoading: statsLoading } = useQuery({
    queryKey: ['/api/team/stats'],
    enabled: !!user?.id,
  });

  // Fetch team members
  const { data: teamMembers, isLoading: membersLoading } = useQuery({
    queryKey: ['/api/team/members'],
    enabled: !!user?.id,
  });

  // Fetch pending invitations
  const { data: pendingInvites, isLoading: invitesLoading } = useQuery({
    queryKey: ['/api/team/invites'],
    enabled: !!user?.id,
  });

  // Invite team member mutation
  const inviteMutation = useMutation({
    mutationFn: (data: { email: string; roleKey: string }) => 
      apiRequest('POST', '/api/team/invite', data),
    onSuccess: () => {
      toast({
        title: "Invitation sent!",
        description: "The team member will receive an email invitation.",
      });
      setIsInviteDialogOpen(false);
      setInviteEmail("");
      setInviteRole("");
      queryClient.invalidateQueries({ queryKey: ['/api/team/stats'] });
      queryClient.invalidateQueries({ queryKey: ['/api/team/invites'] });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to send invitation",
        description: error.message || "Please try again.",
        variant: "destructive",
      });
    },
  });

  // Cancel invitation mutation
  const cancelInviteMutation = useMutation({
    mutationFn: (invitationId: string) => 
      apiRequest('DELETE', `/api/team/invites/${invitationId}`),
    onSuccess: () => {
      toast({
        title: "Invitation cancelled",
        description: "The invitation has been cancelled.",
      });
      queryClient.invalidateQueries({ queryKey: ['/api/team/invites'] });
      queryClient.invalidateQueries({ queryKey: ['/api/team/stats'] });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to cancel invitation",
        description: error.message || "Please try again.",
        variant: "destructive",
      });
    },
  });

  // Resend invitation mutation
  const resendInviteMutation = useMutation({
    mutationFn: (invitationId: string) => 
      apiRequest('POST', `/api/team/invites/${invitationId}/resend`),
    onSuccess: () => {
      toast({
        title: "Invitation resent",
        description: "The invitation has been sent again.",
      });
      queryClient.invalidateQueries({ queryKey: ['/api/team/invites'] });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to resend invitation",
        description: error.message || "Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleInvite = () => {
    if (!inviteEmail || !inviteRole) {
      toast({
        title: "Missing information",
        description: "Please enter an email and select a role.",
        variant: "destructive",
      });
      return;
    }

    inviteMutation.mutate({ email: inviteEmail, roleKey: inviteRole });
  };

  const getRoleBadgeVariant = (roleKey: string) => {
    switch (roleKey) {
      case 'tenant_admin': return 'default';
      case 'admin': return 'secondary';
      case 'posting_user': return 'outline';
      case 'connect_only': return 'outline';
      case 'viewer': return 'outline';
      default: return 'outline';
    }
  };

  const getRoleDisplayName = (roleKey: string) => {
    switch (roleKey) {
      case 'tenant_admin': return 'Owner';
      case 'admin': return 'Admin';
      case 'posting_user': return 'Publisher';
      case 'connect_only': return 'Connector';
      case 'viewer': return 'Viewer';
      default: return roleKey;
    }
  };

  const formatExpiresAt = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffDays = Math.ceil((date.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    
    if (diffDays < 0) return "Expired";
    if (diffDays === 0) return "Expires today";
    if (diffDays === 1) return "Expires tomorrow";
    return `Expires in ${diffDays} days`;
  };

  if (statsLoading || membersLoading || invitesLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
      <div className="flex items-center justify-between space-y-2">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Team</h2>
          <p className="text-muted-foreground">
            Manage team members and their permissions
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Dialog open={isInviteDialogOpen} onOpenChange={setIsInviteDialogOpen}>
            <DialogTrigger asChild>
              <Button data-testid="button-invite-member">
                <UserPlus className="mr-2 h-4 w-4" />
                Invite Member
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Invite Team Member</DialogTitle>
                <DialogDescription>
                  Send an invitation to add a new member to your team.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div>
                  <Label htmlFor="email">Email Address</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="colleague@company.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    data-testid="input-invite-email"
                  />
                </div>
                <div>
                  <Label htmlFor="role">Role</Label>
                  <Select value={inviteRole} onValueChange={setInviteRole}>
                    <SelectTrigger data-testid="select-invite-role">
                      <SelectValue placeholder="Select a role" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Admin - Full access except billing</SelectItem>
                      <SelectItem value="posting_user">Publisher - Create and schedule content</SelectItem>
                      <SelectItem value="connect_only">Connector - Connect social accounts only</SelectItem>
                      <SelectItem value="viewer">Viewer - Read-only access</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex justify-end space-x-2">
                  <Button 
                    variant="outline" 
                    onClick={() => setIsInviteDialogOpen(false)}
                    data-testid="button-cancel-invite"
                  >
                    Cancel
                  </Button>
                  <Button 
                    onClick={handleInvite}
                    disabled={inviteMutation.isPending}
                    data-testid="button-send-invite"
                  >
                    {inviteMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Send Invitation
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Members</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{(teamStats as any)?.totalMembers || 0}</div>
            <p className="text-xs text-muted-foreground">
              Team members
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Invites</CardTitle>
            <Mail className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{(teamStats as any)?.activeInvites || 0}</div>
            <p className="text-xs text-muted-foreground">
              Pending invitations
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Admins</CardTitle>
            <Shield className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{(teamStats as any)?.admins || 0}</div>
            <p className="text-xs text-muted-foreground">
              Admin users
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Publishers</CardTitle>
            <Settings className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{(teamStats as any)?.publishers || 0}</div>
            <p className="text-xs text-muted-foreground">
              Content creators
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Team Members</CardTitle>
            <CardDescription>
              Manage your team members and their access levels
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {/* Team Members */}
              {(teamMembers as any) && (teamMembers as any).length > 0 ? (
                (teamMembers as any).map((member: any) => (
                  <div key={member.id} className="flex items-center justify-between p-4 border rounded-lg" data-testid={`member-${member.id}`}>
                    <div className="flex items-center space-x-4">
                      <Avatar>
                        <AvatarImage src={member.user.avatarUrl} />
                        <AvatarFallback>
                          {member.user.firstName?.[0]}{member.user.lastName?.[0]}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <h4 className="text-sm font-medium">
                          {member.user.firstName} {member.user.lastName}
                          {member.userId === user?.id && <span className="text-muted-foreground"> (You)</span>}
                        </h4>
                        <p className="text-sm text-muted-foreground">
                          {member.user.email}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Badge variant={getRoleBadgeVariant(member.role.roleKey)}>
                        {getRoleDisplayName(member.role.roleKey)}
                      </Badge>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <Users className="mx-auto h-12 w-12 mb-4" />
                  <h3 className="text-lg font-medium mb-2">No Team Members</h3>
                  <p className="text-sm mb-4">Invite team members to collaborate on your social media management.</p>
                  <Dialog open={isInviteDialogOpen} onOpenChange={setIsInviteDialogOpen}>
                    <DialogTrigger asChild>
                      <Button variant="outline" data-testid="button-invite-first-member">
                        <UserPlus className="mr-2 h-4 w-4" />
                        Invite Your First Team Member
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Invite Team Member</DialogTitle>
                        <DialogDescription>
                          Send an invitation to add a new member to your team.
                        </DialogDescription>
                      </DialogHeader>
                      <div className="space-y-4">
                        <div>
                          <Label htmlFor="email-first">Email Address</Label>
                          <Input
                            id="email-first"
                            type="email"
                            placeholder="colleague@company.com"
                            value={inviteEmail}
                            onChange={(e) => setInviteEmail(e.target.value)}
                            data-testid="input-first-invite-email"
                          />
                        </div>
                        <div>
                          <Label htmlFor="role-first">Role</Label>
                          <Select value={inviteRole} onValueChange={setInviteRole}>
                            <SelectTrigger data-testid="select-first-invite-role">
                              <SelectValue placeholder="Select a role" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="admin">Admin - Full access except billing</SelectItem>
                              <SelectItem value="posting_user">Publisher - Create and schedule content</SelectItem>
                              <SelectItem value="connect_only">Connector - Connect social accounts only</SelectItem>
                              <SelectItem value="viewer">Viewer - Read-only access</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="flex justify-end space-x-2">
                          <Button 
                            variant="outline" 
                            onClick={() => setIsInviteDialogOpen(false)}
                            data-testid="button-cancel-first-invite"
                          >
                            Cancel
                          </Button>
                          <Button 
                            onClick={handleInvite}
                            disabled={inviteMutation.isPending}
                            data-testid="button-send-first-invite"
                          >
                            {inviteMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Send Invitation
                          </Button>
                        </div>
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Pending Invitations Section */}
        {(pendingInvites as any) && (pendingInvites as any).length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-5 w-5" />
                Pending Invitations
              </CardTitle>
              <CardDescription>
                Invitations sent but not yet accepted
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {(pendingInvites as any).map((invite: any) => (
                  <div 
                    key={invite.id} 
                    className="flex items-center justify-between p-4 border rounded-lg"
                    data-testid={`invitation-${invite.id}`}
                  >
                    <div className="flex items-center space-x-4">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
                        <Mail className="h-5 w-5" />
                      </div>
                      <div>
                        <h4 className="text-sm font-medium">{invite.email}</h4>
                        <p className="text-sm text-muted-foreground">
                          {invite.expiresAt && formatExpiresAt(invite.expiresAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Badge variant={getRoleBadgeVariant(invite.roleKey)}>
                        {getRoleDisplayName(invite.roleKey)}
                      </Badge>
                      <div className="flex space-x-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => resendInviteMutation.mutate(invite.id)}
                          disabled={resendInviteMutation.isPending}
                          data-testid={`button-resend-${invite.id}`}
                          title="Resend invitation"
                        >
                          {resendInviteMutation.isPending ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <RotateCcw className="h-3 w-3" />
                          )}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => cancelInviteMutation.mutate(invite.id)}
                          disabled={cancelInviteMutation.isPending}
                          data-testid={`button-cancel-${invite.id}`}
                          title="Cancel invitation"
                        >
                          {cancelInviteMutation.isPending ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <X className="h-3 w-3" />
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Roles & Permissions</CardTitle>
            <CardDescription>
              Understanding team roles and what they can do
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex items-start space-x-4">
                <Badge variant="default">Owner</Badge>
                <div>
                  <h4 className="text-sm font-medium">Full Access</h4>
                  <p className="text-sm text-muted-foreground">
                    Can manage team, billing, integrations, and all content
                  </p>
                </div>
              </div>
              <div className="flex items-start space-x-4">
                <Badge variant="secondary">Admin</Badge>
                <div>
                  <h4 className="text-sm font-medium">Administrative Access</h4>
                  <p className="text-sm text-muted-foreground">
                    Can manage team members, integrations, and all content
                  </p>
                </div>
              </div>
              <div className="flex items-start space-x-4">
                <Badge variant="outline">Publisher</Badge>
                <div>
                  <h4 className="text-sm font-medium">Content Creation</h4>
                  <p className="text-sm text-muted-foreground">
                    Can create, edit, and publish content across connected platforms
                  </p>
                </div>
              </div>
              <div className="flex items-start space-x-4">
                <Badge variant="outline">Viewer</Badge>
                <div>
                  <h4 className="text-sm font-medium">Read-Only Access</h4>
                  <p className="text-sm text-muted-foreground">
                    Can view analytics and content but cannot create or edit
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}